import React from 'react';
import { CharacterId, Expression } from '../game/types';

interface Props {
  character: CharacterId;
  expression: Expression;
  size?: number;
}

const PALETTE: Record<
  CharacterId,
  {
    bg1: string;
    bg2: string;
    skin: string;
    hair: string;
    outfit: string;
    accent: string;
    glasses?: boolean;
    mustache?: boolean;
    beard?: boolean;
    headset?: boolean;
    cap?: boolean;
    bandana?: boolean;
    female?: boolean;
  }
> = {
  kai: {
    bg1: '#0a2533',
    bg2: '#05121a',
    skin: '#c98e68',
    hair: '#0f1117',
    outfit: '#0f7e94',
    accent: '#00e5ff',
    mustache: true,
  },
  meena: {
    bg1: '#092c38',
    bg2: '#1a112b',
    skin: '#cf9570',
    hair: '#111018',
    outfit: '#ff2e88',
    accent: '#00e5ff',
    headset: true,
    female: true,
  },
  rathnavel: {
    bg1: '#2b1912',
    bg2: '#140c14',
    skin: '#b87d59',
    hair: '#cbd5e1',
    outfit: '#e2e8f0',
    accent: '#ffd166',
    glasses: true,
    mustache: true,
  },
  dev: {
    bg1: '#0e223d',
    bg2: '#08101c',
    skin: '#c98e68',
    hair: '#14171f',
    outfit: '#a3875b',
    accent: '#38bdf8',
    mustache: true,
    cap: true,
  },
  rosie: {
    bg1: '#33102d',
    bg2: '#12081c',
    skin: '#c48966',
    hair: '#1e101c',
    outfit: '#c026d3',
    accent: '#ff2e88',
    female: true,
  },
  gears: {
    bg1: '#14292b',
    bg2: '#091418',
    skin: '#be835f',
    hair: '#17151a',
    outfit: '#d97706',
    accent: '#ffd166',
    bandana: true,
    mustache: true,
  },
  zafar: {
    bg1: '#2e1518',
    bg2: '#120912',
    skin: '#bc815d',
    hair: '#475569',
    outfit: '#334155',
    accent: '#f97316',
    beard: true,
  },
  naidu: {
    bg1: '#181f38',
    bg2: '#0a0e1a',
    skin: '#ba7f5c',
    hair: '#94a3b8',
    outfit: '#8c7248',
    accent: '#ffd166',
    cap: true,
    mustache: true,
  },
  guard: {
    bg1: '#1a242b',
    bg2: '#0c1217',
    skin: '#b87d59',
    hair: '#18181b',
    outfit: '#6b7280',
    accent: '#ff9e3d',
    cap: true,
  },
  shopkeeper: {
    bg1: '#262115',
    bg2: '#120f0a',
    skin: '#c48863',
    hair: '#334155',
    outfit: '#f59e0b',
    accent: '#ffd166',
    mustache: true,
  },
};

export const CharacterPortrait: React.FC<Props> = ({ character, expression, size = 124 }) => {
  const p = PALETTE[character];

  const browOffset = expression === 'tense' ? 3 : expression === 'warm' ? -2 : 0;
  const mouthPath =
    expression === 'warm'
      ? 'M 54 78 Q 64 85 74 78'
      : expression === 'tense'
        ? 'M 55 81 Q 64 76 73 81'
        : 'M 56 80 L 72 80';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 128 128"
      className="shrink-0 rounded-sm border border-[#00e5ff]/30"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`bg-${character}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={p.bg1} />
          <stop offset="100%" stopColor={p.bg2} />
        </linearGradient>
      </defs>
      <rect width="128" height="128" fill={`url(#bg-${character})`} />

      {/* Subtle monsoon diagonal rain lines behind portrait */}
      <g stroke={p.accent} strokeOpacity="0.16" strokeWidth="1.5">
        <line x1="18" y1="0" x2="6" y2="42" />
        <line x1="98" y1="12" x2="86" y2="54" />
        <line x1="118" y1="44" x2="106" y2="86" />
      </g>

      {/* Neon rim halo */}
      <circle cx="64" cy="56" r="40" fill={p.accent} fillOpacity="0.09" />

      {/* Shoulders & Collar */}
      <path d="M 18 128 Q 26 94 64 94 Q 102 94 110 128 Z" fill={p.outfit} />
      <path d="M 52 94 L 64 112 L 76 94 Z" fill="#0d1720" fillOpacity="0.55" />

      {/* Neck */}
      <rect x="55" y="82" width="18" height="18" rx="4" fill={p.skin} />

      {/* Back Hair (female characters) */}
      {p.female && <path d="M 34 52 Q 30 96 42 108 L 86 108 Q 98 96 94 52 Z" fill={p.hair} />}

      {/* Head */}
      <ellipse cx="64" cy="58" rx="25" ry="30" fill={p.skin} />

      {/* Top Hair */}
      <path d="M 38 54 Q 39 24 64 24 Q 89 24 90 54 Q 82 38 64 38 Q 46 38 38 54 Z" fill={p.hair} />

      {/* Police / Guard Cap */}
      {p.cap && (
        <g>
          <path d="M 36 42 Q 64 22 92 42 L 88 46 L 40 46 Z" fill={p.outfit} />
          <rect x="38" y="42" width="52" height="5" fill="#1e293b" />
          <circle cx="64" cy="36" r="3.5" fill={p.accent} />
        </g>
      )}

      {/* Mechanic Bandana (Gears) */}
      {p.bandana && (
        <path d="M 38 40 Q 64 33 90 40 L 89 47 Q 64 40 39 47 Z" fill="#ff2e88" />
      )}

      {/* Radio Host Headphones (Meena) */}
      {p.headset && (
        <g>
          <path d="M 36 58 Q 36 20 64 20 Q 92 20 92 58" fill="none" stroke="#00e5ff" strokeWidth="4" />
          <rect x="31" y="50" width="9" height="20" rx="4" fill="#0f172a" stroke="#00e5ff" strokeWidth="1.5" />
          <rect x="88" y="50" width="9" height="20" rx="4" fill="#0f172a" stroke="#00e5ff" strokeWidth="1.5" />
        </g>
      )}

      {/* Eyebrows */}
      <line x1="48" y1={50 + browOffset} x2="59" y2={50 + (expression === 'tense' ? 3 : 0)} stroke={p.hair} strokeWidth="3" strokeLinecap="round" />
      <line x1="69" y1={50 + (expression === 'tense' ? 3 : 0)} x2="80" y2={50 + browOffset} stroke={p.hair} strokeWidth="3" strokeLinecap="round" />

      {/* Eyes */}
      <circle cx="54" cy="58" r="2.8" fill="#090d14" />
      <circle cx="74" cy="58" r="2.8" fill="#090d14" />
      <circle cx="55" cy="57" r="0.9" fill="#ffffff" />
      <circle cx="75" cy="57" r="0.9" fill="#ffffff" />

      {/* Glasses (Rathnavel) */}
      {p.glasses && (
        <g stroke="#ffd166" strokeWidth="1.8" fill="#ffd166" fillOpacity="0.14">
          <rect x="44" y="52" width="18" height="12" rx="3" />
          <rect x="66" y="52" width="18" height="12" rx="3" />
          <line x1="62" y1="58" x2="66" y2="58" />
        </g>
      )}

      {/* Nose */}
      <path d="M 64 58 L 62 68 L 67 68" fill="none" stroke="#8f5a3c" strokeWidth="1.8" strokeLinecap="round" />

      {/* Mustache / Beard */}
      {p.mustache && (
        <path d="M 52 74 Q 64 70 76 74 Q 64 77 52 74 Z" fill={p.hair} />
      )}
      {p.beard && (
        <path d="M 41 68 Q 45 90 64 91 Q 83 90 87 68 Q 76 81 64 81 Q 52 81 41 68 Z" fill={p.hair} />
      )}

      {/* Mouth */}
      <path d={mouthPath} fill="none" stroke="#3a1e16" strokeWidth="2.4" strokeLinecap="round" />

      {/* Corner Accent */}
      <rect x="0" y="124" width="128" height="4" fill={p.accent} />
    </svg>
  );
};
