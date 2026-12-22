import React, { useEffect, useRef, useState } from 'react';
import type { DistrictId } from '../game/types';
import { CHENNAI_DISTRICTS } from '../game/worldData';

interface DistrictBannerProps {
  district: DistrictId;
  districtLabel: string;
}

/**
 * Greater Chennai GTA-style District Reveal Banner
 * Appears smoothly for 3.2 seconds when Kai crosses into a new district, then fades cleanly away.
 */
export const DistrictBanner: React.FC<DistrictBannerProps> = ({ district, districtLabel }) => {
  const [visible, setVisible] = useState(false);
  const prevDistrictRef = useRef<DistrictId | null>(null);

  useEffect(() => {
    if (prevDistrictRef.current === null) {
      prevDistrictRef.current = district;
      return;
    }
    if (prevDistrictRef.current === district) return;
    prevDistrictRef.current = district;
    setVisible(true);
    const id = window.setTimeout(() => setVisible(false), 3200);
    return () => window.clearTimeout(id);
  }, [district]);

  if (!visible) return null;
  const meta =
    CHENNAI_DISTRICTS.find((d) => d.id === district) ?? CHENNAI_DISTRICTS[0];

  return (
    <div
      className="fixed bottom-24 right-6 z-20 pointer-events-none text-right transition-opacity duration-300"
      aria-live="polite"
    >
      <div className="bg-[#060f18]/88 border border-[#ffd166]/35 px-4 py-2.5">
        <div className="text-lg md:text-2xl font-pixel tracking-wider text-[#ffd166] drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]">
          {districtLabel || meta.name}
        </div>
        <div className="text-xs font-medium text-[#00e5ff] mt-0.5">{meta.tamil}</div>
        <div className="text-[10px] font-mono-num text-[#9cb5c4] mt-0.5">{meta.character}</div>
      </div>
    </div>
  );
};
