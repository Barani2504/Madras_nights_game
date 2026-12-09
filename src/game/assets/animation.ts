export type CardinalDir = 'n' | 's' | 'e' | 'w';

export type CharacterAnimState = 'idle' | 'walk' | 'shoot' | 'melee' | 'hurt' | 'death';

export interface AnimClipDef {
  frames: readonly string[];
  fps: number;
  loop: boolean;
}

/**
 * Converts a continuous radian angle (0 = East, PI/2 = South, PI = West, -PI/2 = North)
 * into one of the four cardinal directions for top-down character sprites.
 */
export function angleToCardinal(angle: number): CardinalDir {
  let a = angle;
  while (a <= -Math.PI) a += Math.PI * 2;
  while (a > Math.PI) a -= Math.PI * 2;
  if (a >= -Math.PI / 4 && a < Math.PI / 4) return 'e';
  if (a >= Math.PI / 4 && a < (3 * Math.PI) / 4) return 's';
  if (a >= (-3 * Math.PI) / 4 && a < -Math.PI / 4) return 'n';
  return 'w';
}

/**
 * Quantizes any continuous radian angle into 0..(numAngles-1) for pre-rotated vehicle frames.
 */
export function angleToFrameIndex(angle: number, numAngles = 16): number {
  const twoPi = Math.PI * 2;
  const normalized = ((angle % twoPi) + twoPi) % twoPi;
  return Math.round((normalized / twoPi) * numAngles) % numAngles;
}

/**
 * Resolves the exact sprite frame key inside the texture atlas for a character variant,
 * animation state, facing direction, and animation timer.
 */
export function resolveCharacterFrame(
  variant: string,
  state: CharacterAnimState,
  dir: CardinalDir,
  animTime: number
): string {
  if (state === 'death') {
    return `char_${variant}_death_0`;
  }
  if (state === 'hurt') {
    return `char_${variant}_hurt_${dir}`;
  }
  if (state === 'shoot') {
    return `char_${variant}_shoot_${dir}`;
  }
  if (state === 'melee') {
    const f = Math.floor(animTime * 12) % 2;
    return `char_${variant}_melee_${dir}_${f}`;
  }
  if (state === 'walk') {
    const f = Math.floor(animTime * 8) % 2;
    return `char_${variant}_walk_${dir}_${f}`;
  }
  return `char_${variant}_idle_${dir}`;
}

export function resolveVehicleFrame(kind: string, angle: number, numAngles = 16): string {
  const idx = angleToFrameIndex(angle, numAngles);
  return `veh_${kind}_${String(idx).padStart(2, '0')}`;
}
