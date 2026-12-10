import React from 'react';
import type { WeaponId } from '../game/types';
import { WEAPONS } from '../game/worldData';

interface WeaponWheelProps {
  open: boolean;
  activeWeapon: WeaponId;
  unlockedWeapons: WeaponId[];
  onSelectWeapon: (w: WeaponId) => void;
  onClose: () => void;
}

/**
 * Radial GTA V-style Weapon Wheel (toggled via Tab or the weapon HUD button).
 * Clean dark translucent geometry with zero backdrop-filter blur over WebGL.
 */
export const WeaponWheel: React.FC<WeaponWheelProps> = ({
  open,
  activeWeapon,
  unlockedWeapons,
  onSelectWeapon,
  onClose,
}) => {
  if (!open || unlockedWeapons.length === 0) return null;

  const radius = 104;
  const count = unlockedWeapons.length;

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#040a10]/55 pointer-events-auto"
      onClick={onClose}
      role="dialog"
      aria-label="Weapon Wheel"
    >
      <div
        className="relative w-72 h-72 rounded-full bg-[#07111a]/94 border border-[#00e5ff]/40 shadow-[0_16px_48px_rgba(0,0,0,0.85)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Center Active Weapon Readout */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center px-16">
          <div className="text-[10px] font-mono-num text-[#8aa4b5]">EQUIPPED</div>
          <div
            className="text-sm font-pixel mt-0.5"
            style={{ color: WEAPONS[activeWeapon].color }}
          >
            {WEAPONS[activeWeapon].name}
          </div>
          <div className="text-[10px] font-mono-num text-[#9cb5c4] mt-1">
            DMG {WEAPONS[activeWeapon].damage} · RNG {Math.round(WEAPONS[activeWeapon].range / 13.5)}m
          </div>
        </div>

        {/* Radial Weapon Slots */}
        {unlockedWeapons.map((wid, idx) => {
          const angle = (idx / count) * Math.PI * 2 - Math.PI / 2;
          const x = 144 + Math.cos(angle) * radius;
          const y = 144 + Math.sin(angle) * radius;
          const w = WEAPONS[wid];
          const isActive = wid === activeWeapon;

          return (
            <button
              key={wid}
              type="button"
              onClick={() => {
                onSelectWeapon(wid);
                onClose();
              }}
              style={{
                left: `${x}px`,
                top: `${y}px`,
                transform: 'translate(-50%, -50%)',
                borderColor: isActive ? '#ff2e88' : 'rgba(0,229,255,0.28)',
              }}
              className={`absolute px-2.5 py-1.5 min-w-[74px] text-center border transition-colors cursor-pointer ${
                isActive
                  ? 'bg-[#ff2e88] text-white font-bold'
                  : 'bg-[#0b1b29]/95 text-[#dbe9f0] hover:bg-[#152d42]'
              }`}
            >
              <div className="text-[10px] font-mono-num whitespace-nowrap">
                {idx + 1}. {w.name.split(' ')[0]}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
