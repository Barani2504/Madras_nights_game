import React, { useEffect, useRef, useState } from 'react';
import { ControlAction, TouchControlsMode } from '../game/types';

interface TouchControlsProps {
  mode: TouchControlsMode;
  inVehicle: boolean;
  onStickChange: (x: number, y: number) => void;
  onHoldAction: (action: ControlAction, pressed: boolean) => void;
  onTapAction: (action: ControlAction) => void;
}

export function detectTouchCapableDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const touchPts = typeof navigator !== 'undefined' && (navigator.maxTouchPoints ?? 0) > 0;
  return coarse || touchPts;
}

export const TouchControls: React.FC<TouchControlsProps> = ({
  mode,
  inVehicle,
  onStickChange,
  onHoldAction,
  onTapAction,
}) => {
  const [touchDevice, setTouchDevice] = useState<boolean>(() => detectTouchCapableDevice());
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const stickPointerId = useRef<number | null>(null);
  const stickOriginRef = useRef<{ cx: number; cy: number }>({ cx: 0, cy: 0 });
  const stickBaseRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const update = () => setTouchDevice(detectTouchCapableDevice());
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  const visible = mode === 'on' || (mode === 'auto' && touchDevice);

  const releaseAllRef = useRef<() => void>(() => {});
  releaseAllRef.current = () => {
    stickPointerId.current = null;
    setKnobOffset({ x: 0, y: 0 });
    onStickChange(0, 0);
    onHoldAction('fire', false);
    onHoldAction('sprint', false);
    onHoldAction('handbrake', false);
    onHoldAction('moveUp', false);
    onHoldAction('moveDown', false);
  };

  useEffect(() => {
    if (!visible) {
      releaseAllRef.current();
    }
  }, [visible]);

  useEffect(() => {
    // Switching between on-foot and vehicle changes button bindings (GAS/FIRE, DRIFT/RUN, REV hidden)
    // so release any held action immediately to prevent stuck throttle/fire inputs.
    releaseAllRef.current();
  }, [inVehicle]);

  useEffect(() => {
    return () => {
      releaseAllRef.current();
    };
  }, []);

  if (!visible) return null;

  const maxRadius = 42;

  const updateStickFromClient = (clientX: number, clientY: number) => {
    const dx = clientX - stickOriginRef.current.cx;
    const dy = clientY - stickOriginRef.current.cy;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(maxRadius, dist);
    const nx = dist > 0.01 ? (dx / dist) * (clamped / maxRadius) : 0;
    const ny = dist > 0.01 ? (dy / dist) * (clamped / maxRadius) : 0;
    setKnobOffset({ x: nx * maxRadius, y: ny * maxRadius });
    onStickChange(nx, ny);
  };

  const handleStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerId.current !== null) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    stickPointerId.current = e.pointerId;
    const rect = stickBaseRef.current?.getBoundingClientRect();
    if (rect) {
      stickOriginRef.current = {
        cx: rect.left + rect.width / 2,
        cy: rect.top + rect.height / 2,
      };
    }
    updateStickFromClient(e.clientX, e.clientY);
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    updateStickFromClient(e.clientX, e.clientY);
  };

  const handleStickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    stickPointerId.current = null;
    setKnobOffset({ x: 0, y: 0 });
    onStickChange(0, 0);
  };

  const holdProps = (action: ControlAction) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      onHoldAction(action, true);
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      onHoldAction(action, false);
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      onHoldAction(action, false);
    },
  });

  return (
    <div
      className="fixed inset-x-0 z-20 pointer-events-none flex items-end justify-between px-3 sm:px-6 select-none"
      style={{ bottom: 'max(4.5rem, calc(env(safe-area-inset-bottom) + 3.5rem))' }}
    >
      {/* Left Virtual Analog Thumbstick (Move / Steer) */}
      <div
        ref={stickBaseRef}
        onPointerDown={handleStickDown}
        onPointerMove={handleStickMove}
        onPointerUp={handleStickUp}
        onPointerCancel={handleStickUp}
        style={{ touchAction: 'none' }}
        aria-label="Virtual movement joystick"
        className="pointer-events-auto relative w-28 h-28 sm:w-32 sm:h-32 rounded-full bg-[#07111a]/78 border-2 border-[#00e5ff]/55 flex items-center justify-center shadow-[0_8px_24px_rgba(0,0,0,0.5)]"
      >
        <div className="absolute inset-3 rounded-full border border-[#00e5ff]/20" />
        <div
          className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-[#00e5ff]/85 border-2 border-white shadow-[0_0_16px_rgba(0,229,255,0.5)]"
          style={{
            transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
          }}
        />
      </div>

      {/* Right Tactical Action Pad */}
      <div className="pointer-events-auto flex flex-col items-end gap-2" style={{ touchAction: 'none' }}>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onTapAction('weaponNext');
            }}
            className="px-3 py-2 rounded-md bg-[#07111a]/85 border border-[#00e5ff]/45 text-[#eef6f8] font-pixel text-[10px] active:bg-[#00e5ff] active:text-[#04101a]"
          >
            WEAP
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onTapAction(inVehicle ? 'horn' : 'dodge');
            }}
            className="px-3 py-2 rounded-md bg-[#07111a]/85 border border-[#ffd166]/55 text-[#ffd166] font-pixel text-[10px] active:bg-[#ffd166] active:text-[#04101a]"
          >
            {inVehicle ? 'HORN' : 'ROLL'}
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onTapAction('interact');
            }}
            className="px-3 py-2 rounded-md bg-[#0a1a29]/90 border border-[#ffd166]/75 text-[#ffd166] font-pixel text-[10px] active:bg-[#ffd166] active:text-[#04101a]"
          >
            {inVehicle ? 'EXIT' : 'USE'}
          </button>
        </div>

        <div className="flex items-center gap-2 sm:gap-2.5">
          {inVehicle && (
            <button
              type="button"
              {...holdProps('moveDown')}
              className="w-14 h-14 rounded-full bg-[#1a0d16]/88 border-2 border-amber-400/75 text-amber-300 font-pixel text-[10px] active:bg-amber-400 active:text-[#04101a]"
            >
              REV
            </button>
          )}

          <button
            type="button"
            {...holdProps(inVehicle ? 'handbrake' : 'sprint')}
            className="w-14 h-14 rounded-full bg-[#0a1a29]/85 border-2 border-[#00e5ff]/75 text-[#00e5ff] font-pixel text-[10px] active:bg-[#00e5ff] active:text-[#04101a]"
          >
            {inVehicle ? 'DRIFT' : 'RUN'}
          </button>

          <button
            type="button"
            {...holdProps(inVehicle ? 'moveUp' : 'fire')}
            className="w-16 h-16 rounded-full bg-[#ff2e88]/85 border-2 border-white text-white font-pixel text-xs shadow-[0_0_20px_rgba(255,46,136,0.45)] active:scale-95"
          >
            {inVehicle ? 'GAS' : 'FIRE'}
          </button>
        </div>
      </div>
    </div>
  );
};
