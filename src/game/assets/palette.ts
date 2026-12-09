/**
 * Locked 32-color "Neon Monsoon 1987" palette for Marina Nights.
 * Every procedural tile, vehicle, character, building, and UI sprite draws exclusively from this palette.
 */
export const NEON_MONSOON_PALETTE = {
  // Deep shadows & night waters (0-7)
  void: '#040a11',
  abyss: '#07141f',
  deepTeal: '#0b1d2b',
  wetAsphalt: '#111d29',
  indigoShadow: '#161b30',
  slateDark: '#1c2b3a',
  harbourBlue: '#243a4d',
  steelMid: '#365268',

  // Midtones & stonework (8-15)
  concreteDark: '#2b3945',
  concreteMid: '#445869',
  concreteLight: '#6b8394',
  mistGrey: '#9cb5c4',
  chalkWhite: '#e6f1f5',
  warmStone: '#3d3028',
  rustBrown: '#78482f',
  terracotta: '#b55d3c',

  // Neon accents & lighting (16-23)
  hotPink: '#ff2e88',
  magentaDeep: '#a61c63',
  electricCyan: '#00e5ff',
  cyanDeep: '#0a7f96',
  sodiumAmber: '#ff9e3d',
  warmGold: '#ffd166',
  crimsonRed: '#ff3b5c',
  policeBlue: '#29b6f6',

  // Character skin, foliage & coastal accents (24-31)
  skinLight: '#d9a17c',
  skinMid: '#be835f',
  skinShadow: '#875439',
  hairBlack: '#0e1018',
  palmDark: '#0c3f3a',
  palmMid: '#176e60',
  allyEmerald: '#10b981',
  taxiYellow: '#f7c924',
} as const;

export type PaletteKey = keyof typeof NEON_MONSOON_PALETTE;

export const PALETTE_LIST: readonly string[] = Object.values(NEON_MONSOON_PALETTE);

export const CHARACTER_PALETTES = {
  kai: { shirt: NEON_MONSOON_PALETTE.cyanDeep, trim: NEON_MONSOON_PALETTE.electricCyan, pants: NEON_MONSOON_PALETTE.indigoShadow },
  kai_pink: { shirt: NEON_MONSOON_PALETTE.magentaDeep, trim: NEON_MONSOON_PALETTE.hotPink, pants: NEON_MONSOON_PALETTE.void },
  kai_amber: { shirt: NEON_MONSOON_PALETTE.rustBrown, trim: NEON_MONSOON_PALETTE.sodiumAmber, pants: NEON_MONSOON_PALETTE.slateDark },
  kai_stealth: { shirt: NEON_MONSOON_PALETTE.slateDark, trim: NEON_MONSOON_PALETTE.mistGrey, pants: NEON_MONSOON_PALETTE.void },
  civilian_a: { shirt: NEON_MONSOON_PALETTE.sodiumAmber, trim: NEON_MONSOON_PALETTE.warmGold, pants: NEON_MONSOON_PALETTE.slateDark },
  civilian_b: { shirt: NEON_MONSOON_PALETTE.magentaDeep, trim: NEON_MONSOON_PALETTE.hotPink, pants: NEON_MONSOON_PALETTE.deepTeal },
  enemy_shark: { shirt: '#6d28d9', trim: NEON_MONSOON_PALETTE.hotPink, pants: NEON_MONSOON_PALETTE.void },
  enemy_zafar: { shirt: NEON_MONSOON_PALETTE.terracotta, trim: NEON_MONSOON_PALETTE.sodiumAmber, pants: NEON_MONSOON_PALETTE.warmStone },
  enemy_guard: { shirt: NEON_MONSOON_PALETTE.crimsonRed, trim: NEON_MONSOON_PALETTE.warmGold, pants: NEON_MONSOON_PALETTE.void },
  police: { shirt: '#9c8359', trim: NEON_MONSOON_PALETTE.policeBlue, pants: '#5e4e34' },
  ally: { shirt: NEON_MONSOON_PALETTE.allyEmerald, trim: NEON_MONSOON_PALETTE.electricCyan, pants: NEON_MONSOON_PALETTE.deepTeal },
  boss_rathnavel: { shirt: NEON_MONSOON_PALETTE.chalkWhite, trim: NEON_MONSOON_PALETTE.warmGold, pants: NEON_MONSOON_PALETTE.indigoShadow },
} as const;

export type CharacterSpriteVariant = keyof typeof CHARACTER_PALETTES;
