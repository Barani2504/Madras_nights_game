import React, { useRef, useState } from 'react';
import type { WeaponId } from '../game/types';
import { WEAPONS } from '../game/worldData';

export const WEAPON_WHEEL_LABELS: Record<WeaponId, string> = {
  fists: 'Fists',
  pipe: 'Pipe',
  pistol: '9mm',
  smg: 'SMG',
  shotgun: 'Shotgun',
  molotov: 'Molotov',
  grenade: 'Grenade',
};

export function getShortWeaponLabel(id: WeaponId): string {
  return WEAPON_WHEEL_LABELS[id] ?? WEAPONS[id]?.name ?? id;
}

export function pickWeaponIndexFromAngle(
  dx: number,
  dy: number,
  count: number,
  deadzonePx = 22
): number {
  if (count <= 0 || Math.hypot(dx, dy) < deadzonePx) return -1;
  // Angle 0 at 12 o'clock (-PI/2), advancing clockwise
  let ang = Math.atan2(dy, dx) + Math.PI / 2;
  while (ang < 0) ang += Math.PI * 2;
  const slice = (Math.PI * 2) / count;
  return Math.floor(((ang + slice * 0.5) % (Math.PI * 2)) / slice) % count;
}

interface WeaponWheelProps {
  open: boolean;
  activeWeapon: WeaponId;
  unlockedWeapons: WeaponId[];
  onSelectWeapon: (w: WeaponId) => void;
  onClose: () => void;
}

/**
 * Radial GTA V-style Weapon Wheel (toggled via Tab or the weapon HUD button).
 * Supports click, pointer hover/drag, and touch release-to-select.
 */
export const WeaponWheel: React.FC<WeaponWheelProps> = ({
  open,
  activeWeapon,
  unlockedWeapons,
  onSelectWeapon,
  onClose,
}) => {
  const wheelRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const [hoverIdx, setHoverIdx] = useState<number>(-1);

  if (!open || unlockedWeapons.length === 0) return null;

  const radius = 104;
  const count = unlockedWeapons.length;
  const previewWeapon = hoverIdx >= 0 && hoverIdx < count ? unlockedWeapons[hoverIdx] : activeWeapon;

  const resolveSlotFromPointer = (clientX: number, clientY: number): number => {
    const el = wheelRef.current;
    if (!el) return -1;
    const rect = el.getBoundingClientRect();
    const dx = clientX - (rect.left + rect.width * 0.5);
    const dy = clientY - (rect.top + rect.height * 0.5);
    return pickWeaponIndexFromAngle(dx, dy, count);
  };

  const commitSlot = (idx: number) => {
    if (idx >= 0 && idx < count) {
      onSelectWeapon(unlockedWeapons[idx]);
    }
    setHoverIdx(-1);
    draggingRef.current = false;
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#040a10]/55 pointer-events-auto"
      onClick={onClose}
      role="dialog"
      aria-label="Weapon Wheel"
    >
      <div
        ref={wheelRef}
        className="relative w-72 h-72 rounded-full bg-[#07111a]/94 border border-[#00e5ff]/40 shadow-[0_16px_48px_rgba(0,0,0,0.85)] touch-none select-none"
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => {
          draggingRef.current = true;
          setHoverIdx(resolveSlotFromPointer(e.clientX, e.clientY));
        }}
        onPointerMove={(e) => {
          setHoverIdx(resolveSlotFromPointer(e.clientX, e.clientY));
        }}
        onPointerLeave={() => {
          if (!draggingRef.current) setHoverIdx(-1);
        }}
        onPointerUp={(e) => {
          if (!draggingRef.current) return;
          const idx = resolveSlotFromPointer(e.clientX, e.clientY);
          draggingRef.current = false;
          if (idx >= 0) commitSlot(idx);
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
          setHoverIdx(-1);
        }}
      >
        {/* Center Active / Hovered Weapon Readout */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center px-16">
          <div className="text-[10px] font-mono-num text-[#8aa4b5]">
            {hoverIdx >= 0 ? 'SELECT' : 'EQUIPPED'}
          </div>
          <div
            className="text-sm font-pixel mt-0.5"
            style={{ color: WEAPONS[previewWeapon].color }}
          >
            {WEAPONS[previewWeapon].name}
          </div>
          <div className="text-[10px] font-mono-num text-[#9cb5c4] mt-1">
            DMG {WEAPONS[previewWeapon].damage} · RNG {Math.round(WEAPONS[previewWeapon].range / 13.5)}m
          </div>
        </div>

        {/* Radial Weapon Slots */}
        {unlockedWeapons.map((wid, idx) => {
          const angle = (idx / count) * Math.PI * 2 - Math.PI / 2;
          const x = 144 + Math.cos(angle) * radius;
          const y = 144 + Math.sin(angle) * radius;
          const isActive = wid === activeWeapon;
          const isHovered = idx === hoverIdx;

          return (
            <button
              key={wid}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                commitSlot(idx);
              }}
              style={{
                left: `${x}px`,
                top: `${y}px`,
                transform: 'translate(-50%, -50%)',
                borderColor: isActive || isHovered ? '#ff2e88' : 'rgba(0,229,255,0.28)',
              }}
              className={`absolute px-2.5 py-1.5 min-w-[74px] text-center border transition-colors cursor-pointer ${
                isActive
                  ? 'bg-[#ff2e88] text-white font-bold'
                  : isHovered
                    ? 'bg-[#1a3a54] text-white font-semibold'
                    : 'bg-[#0b1b29]/95 text-[#dbe9f0] hover:bg-[#152d42]'
              }`}
            >
              <div className="text-[10px] font-mono-num whitespace-nowrap">
                {idx + 1}. {getShortWeaponLabel(wid)}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
