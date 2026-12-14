import { SeededRng } from '../rng';
import type { BuildingRect, MadrasBuildingTypology } from '../types';
import { getBaseTerrainHeight } from './terrainHeight';

/**
 * modularBuildings.ts — Deterministic Modular 1987 Madras Architectural Building Kit
 *
 * Generates instanced multi-part architectural modules per building in a streamed 256 m chunk so
 * every procedural structure reads as a layered 1987 Chennai building from all 4 street sides:
 *  - Ground-floor stone plinths, shopfront awnings, rolling shutters & colonnade pilasters
 *  - Multi-floor 4-sided window bays (dark recessed glass + warm tungsten / tubelight night-lit panes)
 *  - Cantilevered concrete sunshades (chajjas), balconies, parapet walls & stepped heritage silhouettes
 *  - Street-aligned 1987 Tamil bazaar shop signboards & rooftop cinema hoardings
 *  - Cylindrical Sintex / concrete rooftop water tanks, stair headrooms (mumties) & AC units
 *  - Sagging overhead utility / bazaar cables connecting nearby rooftops (1 LineSegments draw call)
 *
 * 100% deterministic via SeededRng (zero Math.random()), zero Three.js dependency so it is
 * directly unit-testable in headless Node/Vitest.
 */

export interface ModularBoxInstance {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly sx: number;
  readonly sy: number;
  readonly sz: number;
  readonly rotY: number;
  readonly colorHex: number;
}

export interface ModularCylinderInstance {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radius: number;
  readonly height: number;
  readonly colorHex: number;
}

export interface OverheadWireSegment {
  readonly x1: number;
  readonly y1: number;
  readonly z1: number;
  readonly x2: number;
  readonly y2: number;
  readonly z2: number;
  readonly sag: number;
}

export interface ChunkModularBuildingLayout {
  /** Ground plinths, awnings, chajjas, balconies, parapet walls & stepped heritage tiers (1 InstancedMesh). */
  readonly trimBoxes: ModularBoxInstance[];
  /** Recessed 4-sided window panels & metal shop shutters (1 InstancedMesh). */
  readonly windowDarkBoxes: ModularBoxInstance[];
  /** Warm tungsten / tubelight lit window panes modulated by nightStrength (1 InstancedMesh). */
  readonly windowLitBoxes: ModularBoxInstance[];
  /** Street-aligned Tamil shop signboards & rooftop cinema hoardings (1 InstancedMesh). */
  readonly signageBoxes: ModularBoxInstance[];
  /** Cylindrical rooftop water tanks (1 InstancedMesh). */
  readonly waterTanks: ModularCylinderInstance[];
  /** Overhead sagging utility wires between nearby rooftops (1 LineSegments). */
  readonly wires: OverheadWireSegment[];
}

const SIGN_PALETTE_1987 = [
  0xd93829, // Madras vermilion cinema red
  0xe6a117, // Turmeric / marigold yellow
  0x1d6fa5, // Classic cobalt signboard blue
  0x1f8a5b, // Emerald bazaar green
  0xd95f18, // Saffron orange
  0xc92a6a, // Deep magenta silk-house pink
] as const;

const BALCONY_PALETTE = [0xd6cbb8, 0xbdb19e, 0x9aa4ab, 0xc9b498, 0xa89b89] as const;
const PLINTH_PALETTE = [0x6e6961, 0x7a7368, 0x5c5852, 0x82786a] as const;
const GOPURAM_TIER_PALETTE = [0xd49b57, 0xc97b42, 0xb95c38, 0xdfae62] as const;
const TANK_PALETTE = [0x1b2630, 0x263847, 0x7b838a, 0x8f8a7e] as const;
const SHUTTER_PALETTE = [0x3c5263, 0x4b575f, 0x2f5a4a, 0x5d4a3c] as const;

type WallFace = 'south' | 'north' | 'east' | 'west';

function hashChunkSeed(chunkKey: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < chunkKey.length; i++) {
    h ^= chunkKey.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return (h ^ 0x517cc1b7) >>> 0;
}

function getBuildingHeightWu(b: BuildingRect): number {
  return 48 + b.heightOffset * 4.4;
}

function getTypology(b: BuildingRect): MadrasBuildingTypology {
  return b.typology ?? 'shophouse';
}

/**
 * Picks a deterministic primary street-facing wall for a building, favouring its longer facade
 * so shopfronts and balconies naturally face adjacent avenues.
 */
function pickPrimaryFace(b: BuildingRect, rng: SeededRng): WallFace {
  const preferNS = b.w >= b.h * 0.9;
  if (preferNS) {
    return rng.next() < 0.58 ? 'south' : 'north';
  }
  return rng.next() < 0.54 ? 'east' : 'west';
}

function makeWallAlignedBox(
  b: BuildingRect,
  face: WallFace,
  alongOffset: number,
  y: number,
  outwardOffset: number,
  spanWidth: number,
  height: number,
  depth: number,
  colorHex: number
): ModularBoxInstance {
  const bx = b.x + b.w * 0.5;
  const bz = b.y + b.h * 0.5;
  if (face === 'south') {
    return {
      x: bx + alongOffset,
      y,
      z: b.y + b.h + outwardOffset,
      sx: spanWidth,
      sy: height,
      sz: depth,
      rotY: 0,
      colorHex,
    };
  }
  if (face === 'north') {
    return {
      x: bx + alongOffset,
      y,
      z: b.y - outwardOffset,
      sx: spanWidth,
      sy: height,
      sz: depth,
      rotY: 0,
      colorHex,
    };
  }
  if (face === 'east') {
    return {
      x: b.x + b.w + outwardOffset,
      y,
      z: bz + alongOffset,
      sx: depth,
      sy: height,
      sz: spanWidth,
      rotY: 0,
      colorHex,
    };
  }
  // west
  return {
    x: b.x - outwardOffset,
    y,
    z: bz + alongOffset,
    sx: depth,
    sy: height,
    sz: spanWidth,
    rotY: 0,
    colorHex,
  };
}

function faceSpanLength(b: BuildingRect, face: WallFace): number {
  return face === 'south' || face === 'north' ? b.w : b.h;
}

/**
 * Pure deterministic builder producing all instanced modular architectural parts for one chunk.
 * Enforces strict per-chunk caps so draw calls and instance counts remain tightly bounded.
 */
export function generateChunkModularBuildings(
  chunkKey: string,
  buildings: readonly BuildingRect[],
  detailScale = 1.0
): ChunkModularBuildingLayout {
  const rng = new SeededRng(hashChunkSeed(chunkKey));
  const trimBoxes: ModularBoxInstance[] = [];
  const windowDarkBoxes: ModularBoxInstance[] = [];
  const windowLitBoxes: ModularBoxInstance[] = [];
  const signageBoxes: ModularBoxInstance[] = [];
  const waterTanks: ModularCylinderInstance[] = [];
  const wires: OverheadWireSegment[] = [];

  if (buildings.length === 0 || detailScale <= 0) {
    return {
      trimBoxes,
      windowDarkBoxes,
      windowLitBoxes,
      signageBoxes,
      waterTanks,
      wires,
    };
  }

  // Hard instance caps per 256 m chunk to guarantee stable frame budgets
  const maxTrim = Math.floor(220 * detailScale);
  const maxWinDark = Math.floor(260 * detailScale);
  const maxWinLit = Math.floor(140 * detailScale);
  const maxSign = Math.floor(72 * detailScale);
  const maxTanks = Math.floor(48 * detailScale);
  const maxWires = Math.floor(24 * detailScale);

  // Per-building trim budget prevents early buildings from starving later buildings in dense chunks
  const avgTrimBudget = Math.max(2, Math.floor(maxTrim / Math.max(1, buildings.length)));
  const roofAnchors: Array<{ x: number; y: number; z: number }> = [];

  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    const typology = getTypology(b);
    const bx = b.x + b.w * 0.5;
    const bz = b.y + b.h * 0.5;
    const groundY = getBaseTerrainHeight(bx, bz);
    const h = getBuildingHeightWu(b);
    const roofY = groundY + h + 4.8;
    const floors = Math.max(1, Math.min(4, Math.floor(h / 28)));
    const primaryFace = pickPrimaryFace(b, rng);
    const primarySpan = faceSpanLength(b, primaryFace);
    let bldTrimUsed = 0;
    const bldTrimCap = Math.min(avgTrimBudget + 2, 6);

    const pushTrim = (inst: ModularBoxInstance): boolean => {
      if (trimBoxes.length >= maxTrim || bldTrimUsed >= bldTrimCap) return false;
      trimBoxes.push(inst);
      bldTrimUsed++;
      return true;
    };

    roofAnchors.push({ x: bx, y: roofY + 3.5, z: bz });

    // 1. Architectural base plinth / stepped Dravidian gopuram tiers / pitched warehouse ridge
    if (typology === 'temple_gopuram') {
      // Multi-tiered stepped Dravidian gopuram crown silhouette
      for (let tier = 0; tier < 3; tier++) {
        const shrink = 0.84 - tier * 0.17;
        pushTrim({
          x: bx,
          y: roofY + 5 + tier * 11,
          z: bz,
          sx: Math.max(22, b.w * shrink),
          sy: 9.5,
          sz: Math.max(22, b.h * shrink),
          rotY: 0,
          colorHex: GOPURAM_TIER_PALETTE[tier % GOPURAM_TIER_PALETTE.length],
        });
      }
    } else if (typology === 'indo_saracenic') {
      // Ground-floor stone plinth + projecting cornice belt course
      pushTrim({
        x: bx,
        y: groundY + 4.2,
        z: bz,
        sx: b.w + 4.2,
        sy: 8.4,
        sz: b.h + 4.2,
        rotY: 0,
        colorHex: PLINTH_PALETTE[rng.int(0, PLINTH_PALETTE.length - 1)],
      });
      pushTrim({
        x: bx,
        y: groundY + h * 0.52,
        z: bz,
        sx: b.w + 5.0,
        sy: 3.4,
        sz: b.h + 5.0,
        rotY: 0,
        colorHex: 0xd9cbb6,
      });
      // Rooftop balustrade cornice rim
      pushTrim({
        x: bx,
        y: roofY + 3.2,
        z: bz,
        sx: b.w + 3.4,
        sy: 5.5,
        sz: b.h + 3.4,
        rotY: 0,
        colorHex: 0xcabaa3,
      });
    } else if (typology === 'warehouse') {
      // Industrial roof monitor / pitched gable skylight ridge
      const ridgeLongX = b.w >= b.h;
      pushTrim({
        x: bx,
        y: roofY + 5.2,
        z: bz,
        sx: ridgeLongX ? b.w * 0.88 : b.w * 0.44,
        sy: 9.2,
        sz: ridgeLongX ? b.h * 0.44 : b.h * 0.88,
        rotY: 0,
        colorHex: 0x5c6670,
      });
    } else if (typology !== 'slum_hut' && typology !== 'tea_stall') {
      // Ground stone plinth molding on apartments, shophouses & cinemas
      pushTrim({
        x: bx,
        y: groundY + 3.2,
        z: bz,
        sx: b.w + 3.0,
        sy: 6.4,
        sz: b.h + 3.0,
        rotY: 0,
        colorHex: PLINTH_PALETTE[rng.int(0, PLINTH_PALETTE.length - 1)],
      });
    }

    // 2. Street-facing ground-floor shopfront shutters & sunshade awnings
    if (
      typology === 'shophouse' ||
      typology === 'cinema_hall' ||
      typology === 'tea_stall' ||
      typology === 'apartment'
    ) {
      const awningColor =
        typology === 'tea_stall'
          ? 0x246b8c
          : typology === 'cinema_hall'
            ? 0xb82e24
            : BALCONY_PALETTE[rng.int(0, BALCONY_PALETTE.length - 1)];

      pushTrim(
        makeWallAlignedBox(
          b,
          primaryFace,
          0,
          groundY + 22,
          4.2,
          primarySpan * 0.9,
          2.6,
          8.8,
          awningColor
        )
      );

      if (windowDarkBoxes.length < maxWinDark && typology !== 'apartment') {
        const shutterHex = SHUTTER_PALETTE[rng.int(0, SHUTTER_PALETTE.length - 1)];
        windowDarkBoxes.push(
          makeWallAlignedBox(
            b,
            primaryFace,
            0,
            groundY + 10.5,
            0.9,
            Math.min(primarySpan * 0.64, 58),
            19,
            1.6,
            shutterHex
          )
        );
      }
    }

    // 3. Upper-floor 4-sided windows & cantilevered concrete balconies / chajjas
    if (typology !== 'slum_hut' && typology !== 'tea_stall') {
      const colsNS = Math.max(1, Math.min(4, Math.floor(b.w / 38)));
      const colsEW = Math.max(1, Math.min(3, Math.floor(b.h / 44)));
      const startFloor = typology === 'warehouse' ? Math.max(1, floors - 1) : 1;

      for (let fl = startFloor; fl < floors; fl++) {
        const wy = groundY + 18 + fl * 26;
        if (wy > groundY + h - 10) break;

        // Concrete sunshade / balcony ledge on primary street-facing facade
        if (
          typology === 'apartment' ||
          typology === 'indo_saracenic' ||
          typology === 'shophouse'
        ) {
          const isBalcony = typology === 'apartment' && rng.next() < 0.65;
          pushTrim(
            makeWallAlignedBox(
              b,
              primaryFace,
              0,
              wy - (isBalcony ? 5.2 : -6.2),
              isBalcony ? 5.2 : 2.8,
              primarySpan * (isBalcony ? 0.72 : 0.86),
              isBalcony ? 6.4 : 2.2,
              isBalcony ? 10.2 : 5.4,
              BALCONY_PALETTE[rng.int(0, BALCONY_PALETTE.length - 1)]
            )
          );
        }

        const winW = typology === 'indo_saracenic' ? 11 : 13;
        const winH = typology === 'indo_saracenic' ? 15 : 12;
        const litChance = typology === 'warehouse' ? 0.16 : 0.34;

        // South (+Z) and North (-Z) facades
        for (let c = 0; c < colsNS; c++) {
          const frac = (c + 0.5) / colsNS - 0.5;
          const along = frac * (b.w * 0.76);
          const lit = rng.next() < litChance;

          for (const face of ['south', 'north'] as const) {
            if (lit && windowLitBoxes.length < maxWinLit) {
              windowLitBoxes.push(
                makeWallAlignedBox(
                  b,
                  face,
                  along,
                  wy,
                  0.8,
                  winW,
                  winH,
                  1.4,
                  rng.next() < 0.72 ? 0xffd58a : 0xd4ecff
                )
              );
            } else if (windowDarkBoxes.length < maxWinDark) {
              windowDarkBoxes.push(
                makeWallAlignedBox(b, face, along, wy, 0.8, winW, winH, 1.4, 0x1a2634)
              );
            }
          }
        }

        // East (+X) and West (-X) side facades so N-S avenues see real windowed walls
        if (b.h >= 68 && (fl === startFloor || typology === 'apartment' || typology === 'indo_saracenic')) {
          for (let c = 0; c < colsEW; c++) {
            const frac = (c + 0.5) / colsEW - 0.5;
            const along = frac * (b.h * 0.72);
            const lit = rng.next() < litChance * 0.85;

            for (const face of ['east', 'west'] as const) {
              if (lit && windowLitBoxes.length < maxWinLit) {
                windowLitBoxes.push(
                  makeWallAlignedBox(
                    b,
                    face,
                    along,
                    wy,
                    0.8,
                    winW,
                    winH,
                    1.4,
                    rng.next() < 0.72 ? 0xffd58a : 0xd4ecff
                  )
                );
              } else if (windowDarkBoxes.length < maxWinDark) {
                windowDarkBoxes.push(
                  makeWallAlignedBox(b, face, along, wy, 0.8, winW, winH, 1.4, 0x1a2634)
                );
              }
            }
          }
        }
      }
    }

    // 4. Street-aligned shop signage boards & tall painted 1987 Madras cinema hoardings
    if (signageBoxes.length < maxSign) {
      if (typology === 'cinema_hall') {
        signageBoxes.push(
          makeWallAlignedBox(
            b,
            primaryFace,
            0,
            roofY + 16,
            -3.5,
            Math.min(primarySpan * 0.86, 118),
            28,
            3.4,
            SIGN_PALETTE_1987[rng.int(0, SIGN_PALETTE_1987.length - 1)]
          )
        );
      } else if (
        (typology === 'shophouse' || typology === 'tea_stall') &&
        rng.next() < 0.78
      ) {
        signageBoxes.push(
          makeWallAlignedBox(
            b,
            primaryFace,
            rng.range(-primarySpan * 0.1, primarySpan * 0.1),
            groundY + 27.5,
            2.4,
            Math.min(primarySpan * 0.72, 68),
            8.5,
            2.2,
            SIGN_PALETTE_1987[rng.int(0, SIGN_PALETTE_1987.length - 1)]
          )
        );
      } else if (typology === 'apartment' && rng.next() < 0.24) {
        signageBoxes.push({
          x: bx,
          y: roofY + 12,
          z: bz,
          sx: Math.min(b.w * 0.65, 76),
          sy: 20,
          sz: 2.8,
          rotY: rng.next() < 0.5 ? 0 : Math.PI * 0.5,
          colorHex: SIGN_PALETTE_1987[rng.int(0, SIGN_PALETTE_1987.length - 1)],
        });
      }
    }

    // 5. Rooftop water tanks (cylindrical Sintex/concrete) & terrace stair headrooms (mumties)
    if (
      typology !== 'slum_hut' &&
      typology !== 'tea_stall' &&
      typology !== 'temple_gopuram' &&
      waterTanks.length < maxTanks &&
      rng.next() < 0.72
    ) {
      const tankR = rng.range(4.2, 7.0);
      const tankH = rng.range(8.5, 13.5);
      waterTanks.push({
        x: bx + rng.range(-b.w * 0.26, b.w * 0.26),
        y: roofY + tankH * 0.5,
        z: bz + rng.range(-b.h * 0.26, b.h * 0.26),
        radius: tankR,
        height: tankH,
        colorHex: TANK_PALETTE[rng.int(0, TANK_PALETTE.length - 1)],
      });

      if (typology === 'apartment' || typology === 'shophouse') {
        pushTrim({
          x: bx + rng.range(-b.w * 0.18, b.w * 0.18),
          y: roofY + 7.5,
          z: bz + rng.range(-b.h * 0.18, b.h * 0.18),
          sx: Math.min(26, b.w * 0.28),
          sy: 15,
          sz: Math.min(24, b.h * 0.28),
          rotY: 0,
          colorHex: 0x9b9284,
        });
      }
    }
  }

  // 6. Overhead bazaar utility wires spanning nearby rooftops (115 wu .. 680 wu / ~50 m apart)
  const wireRng = new SeededRng((hashChunkSeed(chunkKey) ^ 0x9e3779b9) >>> 0);
  for (let i = 0; i < roofAnchors.length && wires.length < maxWires; i++) {
    const a = roofAnchors[i];
    let bestJ = -1;
    let bestDistSq = 680 * 680;
    for (let j = i + 1; j < roofAnchors.length; j++) {
      const b = roofAnchors[j];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const dSq = dx * dx + dz * dz;
      if (dSq >= 115 * 115 && dSq < bestDistSq) {
        bestDistSq = dSq;
        bestJ = j;
      }
    }
    if (bestJ >= 0 && (wires.length === 0 || wireRng.next() < 0.68)) {
      const b = roofAnchors[bestJ];
      const dist = Math.sqrt(bestDistSq);
      wires.push({
        x1: a.x,
        y1: a.y,
        z1: a.z,
        x2: b.x,
        y2: b.y,
        z2: b.z,
        sag: Math.min(24, dist * 0.04),
      });
    }
  }

  return {
    trimBoxes,
    windowDarkBoxes,
    windowLitBoxes,
    signageBoxes,
    waterTanks,
    wires,
  };
}
