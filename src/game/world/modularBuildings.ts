import { SeededRng } from '../rng';
import type { BuildingRect, MadrasBuildingTypology } from '../types';
import { getBaseTerrainHeight } from './terrainHeight';

/**
 * modularBuildings.ts — Stage 3 Deterministic Modular 1987 Madras Building Kit
 *
 * Generates instanced architectural modules per building in a streamed 256 m chunk so
 * every procedural structure reads as a layered 1987 Madras building rather than a plain box:
 *  - Base ground-floor plinth / shopfront awnings & rolling shutters
 *  - Multi-floor window bays (dark recessed glass + warm tungsten night-lit panes)
 *  - Cantilevered concrete sunshades (chajjas) & balconies
 *  - Bright 1987 Tamil bazaar shop signboards & rooftop cinema hoardings
 *  - Cylindrical Sintex / concrete rooftop water tanks & stair headrooms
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
  /** Recessed ground-floor awnings, chajjas, balconies & cornice ledges (1 InstancedMesh). */
  readonly trimBoxes: ModularBoxInstance[];
  /** Recessed window panels & metal shop shutters (1 InstancedMesh). */
  readonly windowDarkBoxes: ModularBoxInstance[];
  /** Warm tungsten lit window panes modulated by nightStrength (1 InstancedMesh). */
  readonly windowLitBoxes: ModularBoxInstance[];
  /** Colourful Tamil shop signboards & rooftop cinema hoardings (1 InstancedMesh). */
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
const TANK_PALETTE = [0x1b2630, 0x263847, 0x7b838a, 0x8f8a7e] as const;
const SHUTTER_PALETTE = [0x3c5263, 0x4b575f, 0x2f5a4a, 0x5d4a3c] as const;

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

    roofAnchors.push({ x: bx, y: roofY + 3.5, z: bz });

    // 1. Ground-floor shopfront shutters & sunshade awnings (shophouse, cinema, tea_stall, apartment)
    if (
      (typology === 'shophouse' ||
        typology === 'cinema_hall' ||
        typology === 'tea_stall' ||
        typology === 'apartment') &&
      trimBoxes.length < maxTrim
    ) {
      const awningColor =
        typology === 'tea_stall'
          ? 0x246b8c
          : typology === 'cinema_hall'
            ? 0xb82e24
            : BALCONY_PALETTE[rng.int(0, BALCONY_PALETTE.length - 1)];

      // Wrap front (+Z) and side (+X) chajja / overhang
      trimBoxes.push({
        x: bx,
        y: groundY + 22,
        z: b.y + b.h + 4.2,
        sx: b.w * 0.92,
        sy: 2.6,
        sz: 9.0,
        rotY: 0,
        colorHex: awningColor,
      });

      if (windowDarkBoxes.length < maxWinDark && typology !== 'apartment') {
        const shutterHex = SHUTTER_PALETTE[rng.int(0, SHUTTER_PALETTE.length - 1)];
        windowDarkBoxes.push({
          x: bx,
          y: groundY + 10.5,
          z: b.y + b.h + 0.9,
          sx: Math.min(b.w * 0.64, 58),
          sy: 19,
          sz: 1.6,
          rotY: 0,
          colorHex: shutterHex,
        });
      }
    }

    // 2. Upper-floor windows (front +Z and back -Z bands, plus east/west on wide buildings)
    if (typology !== 'slum_hut' && typology !== 'tea_stall') {
      const colsFront = Math.max(1, Math.min(4, Math.floor(b.w / 34)));
      const startFloor = typology === 'warehouse' ? Math.max(1, floors - 1) : 1;

      for (let fl = startFloor; fl < floors; fl++) {
        const wy = groundY + 18 + fl * 26;
        if (wy > groundY + h - 10) break;

        // Concrete sunshade / balcony ledge per floor on residential & civic facades
        if (
          (typology === 'apartment' || typology === 'indo_saracenic' || typology === 'shophouse') &&
          trimBoxes.length < maxTrim
        ) {
          const isBalcony = typology === 'apartment' && rng.next() < 0.6;
          trimBoxes.push({
            x: bx,
            y: wy - (isBalcony ? 5.5 : -6.2),
            z: b.y + b.h + (isBalcony ? 5.4 : 2.8),
            sx: b.w * (isBalcony ? 0.72 : 0.88),
            sy: isBalcony ? 6.5 : 2.2,
            sz: isBalcony ? 10.5 : 5.6,
            rotY: 0,
            colorHex: BALCONY_PALETTE[rng.int(0, BALCONY_PALETTE.length - 1)],
          });
        }

        // Window panes across front (+Z) & rear (-Z)
        for (let c = 0; c < colsFront; c++) {
          const frac = (c + 0.5) / colsFront - 0.5;
          const wx = bx + frac * (b.w * 0.76);
          const lit = rng.next() < (typology === 'warehouse' ? 0.18 : 0.36);
          const winW = typology === 'indo_saracenic' ? 11 : 13;
          const winH = typology === 'indo_saracenic' ? 15 : 12;

          for (const side of [1, -1]) {
            const wz = side > 0 ? b.y + b.h + 0.8 : b.y - 0.8;
            if (lit && windowLitBoxes.length < maxWinLit) {
              windowLitBoxes.push({
                x: wx,
                y: wy,
                z: wz,
                sx: winW,
                sy: winH,
                sz: 1.4,
                rotY: 0,
                colorHex: rng.next() < 0.7 ? 0xffd58a : 0xd4ecff,
              });
            } else if (windowDarkBoxes.length < maxWinDark) {
              windowDarkBoxes.push({
                x: wx,
                y: wy,
                z: wz,
                sx: winW,
                sy: winH,
                sz: 1.4,
                rotY: 0,
                colorHex: 0x1a2634,
              });
            }
          }
        }
      }
    }

    // 3. Shop signage boards & tall painted 1987 Madras cinema hoardings
    if (signageBoxes.length < maxSign) {
      if (typology === 'cinema_hall') {
        // Giant rooftop Tamil film hoarding billboard
        signageBoxes.push({
          x: bx,
          y: roofY + 16,
          z: b.y + b.h - 4,
          sx: Math.min(b.w * 0.86, 118),
          sy: 28,
          sz: 3.4,
          rotY: 0,
          colorHex: SIGN_PALETTE_1987[rng.int(0, SIGN_PALETTE_1987.length - 1)],
        });
      } else if (
        (typology === 'shophouse' || typology === 'tea_stall') &&
        rng.next() < 0.78
      ) {
        // Horizontal bazaar signboard above awning
        signageBoxes.push({
          x: bx + rng.range(-b.w * 0.1, b.w * 0.1),
          y: groundY + 27.5,
          z: b.y + b.h + 2.4,
          sx: Math.min(b.w * 0.72, 68),
          sy: 8.5,
          sz: 2.2,
          rotY: 0,
          colorHex: SIGN_PALETTE_1987[rng.int(0, SIGN_PALETTE_1987.length - 1)],
        });
      } else if (typology === 'apartment' && rng.next() < 0.22) {
        // Occasional commercial rooftop billboard on Mount Road apartments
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

    // 4. Rooftop water tanks (cylindrical Sintex/concrete) & stair headrooms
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

      if (trimBoxes.length < maxTrim && (typology === 'apartment' || typology === 'shophouse')) {
        // Concrete terrace mumty / stair headroom box
        trimBoxes.push({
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

  // 5. Overhead bazaar utility wires spanning nearby rooftops (115 wu .. 680 wu / ~50 m apart)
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
    if (bestJ >= 0 && rng.next() < 0.65) {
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
