import type { RoadSegment } from '../mapLoader';
import { SeededRng } from '../rng';
import type { BuildingRect } from '../types';
import { getBaseTerrainHeight, getTerrainSurfaceKind } from './terrainHeight';
import { CHUNK_SIZE_WU, parseChunkKey } from './worldCoords';

/**
 * chunkProps.ts — Stage 3 Deterministic Per-Chunk Vegetation & 1987 Madras Street Props
 *
 * Generates GPU-instanced environmental detail inside each 256 m × 256 m chunk:
 *  - Vegetation (wind-sway enabled): Banyan/Neem shade trees, coastal shrubs, beach dune grass.
 *  - 1987 Madras Street Props: roadside benches, blue MTC bus-stop shelters, bins,
 *    street-corner power transformers, wooden hand carts (kai-vandi), parked cycles/scooters.
 *
 * Strict clearance checks guarantee props never spawn inside roads, buildings, or ocean water.
 * 100% deterministic via SeededRng (zero Math.random()).
 */

export interface TreePropInstance {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly scale: number;
  readonly rotY: number;
  readonly canopyHex: number;
}

export interface FoliageTuftInstance {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly rotY: number;
  readonly colorHex: number;
}

export type StreetPropKind =
  | 'bench'
  | 'bus_stop'
  | 'bin'
  | 'transformer'
  | 'hand_cart'
  | 'parked_cycle';

export interface StreetPropInstance {
  readonly kind: StreetPropKind;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly rotY: number;
  readonly colorHex: number;
}

export interface ChunkEnvironmentProps {
  readonly shadeTrees: TreePropInstance[];
  readonly shrubs: FoliageTuftInstance[];
  readonly beachGrass: FoliageTuftInstance[];
  readonly streetProps: StreetPropInstance[];
}

const NEEM_CANOPY_HEX = [0x2a5c32, 0x316938, 0x24512b, 0x3a703a] as const;
const SHRUB_HEX = [0x356131, 0x456b34, 0x2c542c, 0x4f7539] as const;
const GRASS_HEX = [0x6e7e3e, 0x7d8a45, 0x5c6e36, 0x878d4a] as const;
const CYCLE_HEX = [0x212930, 0x2d5e6b, 0x7d2929, 0x3b6344] as const;

function hashKey(chunkKey: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < chunkKey.length; i++) {
    h ^= chunkKey.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return (h ^ 0x9e3779b9) >>> 0;
}

function overlapsAnyBuilding(x: number, z: number, pad: number, buildings: readonly BuildingRect[]): boolean {
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    if (x + pad > b.x && x - pad < b.x + b.w && z + pad > b.y && z - pad < b.y + b.h) {
      return true;
    }
  }
  return false;
}

function overlapsAnyRoad(x: number, z: number, pad: number, roads: readonly RoadSegment[]): boolean {
  for (let i = 0; i < roads.length; i++) {
    const r = roads[i];
    if (x + pad > r.x && x - pad < r.x + r.w && z + pad > r.y && z - pad < r.y + r.h) {
      return true;
    }
  }
  return false;
}

/**
 * Pure deterministic vegetation & street-prop layout generator for one 256 m chunk.
 */
export function generateChunkEnvironmentProps(
  chunkKey: string,
  buildings: readonly BuildingRect[],
  roads: readonly RoadSegment[],
  densityScale = 1.0
): ChunkEnvironmentProps {
  const shadeTrees: TreePropInstance[] = [];
  const shrubs: FoliageTuftInstance[] = [];
  const beachGrass: FoliageTuftInstance[] = [];
  const streetProps: StreetPropInstance[] = [];

  if (densityScale <= 0.01) {
    return { shadeTrees, shrubs, beachGrass, streetProps };
  }

  const { cx, cy } = parseChunkKey(chunkKey);
  const x0 = cx * CHUNK_SIZE_WU;
  const z0 = cy * CHUNK_SIZE_WU;
  const rng = new SeededRng(hashKey(chunkKey));

  const maxTrees = Math.floor(16 * densityScale);
  const maxShrubs = Math.floor(28 * densityScale);
  const maxGrass = Math.floor(42 * densityScale);
  const maxProps = Math.floor(34 * densityScale);

  // 1. Roadside Madras street props placed cleanly along road kerbs
  for (let ri = 0; ri < roads.length && streetProps.length < maxProps; ri++) {
    const r = roads[ri];
    if (r.roadClass === 'flyover' || r.roadClass === 'bridge') continue;

    const rx0 = Math.max(x0 + 36, r.x);
    const rx1 = Math.min(x0 + CHUNK_SIZE_WU - 36, r.x + r.w);
    const rz0 = Math.max(z0 + 36, r.y);
    const rz1 = Math.min(z0 + CHUNK_SIZE_WU - 36, r.y + r.h);
    const span = r.orientation === 'h' ? rx1 - rx0 : rz1 - rz0;
    if (span < 160) continue;

    const step = Math.max(150, Math.floor(240 / Math.max(0.35, densityScale)));
    const count = Math.min(8, Math.floor(span / step));

    for (let s = 0; s < count && streetProps.length < maxProps; s++) {
      const side = (s + ri) % 2 === 0 ? -1 : 1;
      const along = (s + 0.5) * (span / count) + rng.range(-22, 22);
      const px =
        r.orientation === 'h'
          ? rx0 + along
          : side < 0
            ? r.x - 18
            : r.x + r.w + 18;
      const pz =
        r.orientation === 'h'
          ? side < 0
            ? r.y - 18
            : r.y + r.h + 18
          : rz0 + along;

      if (px < x0 + 20 || px > x0 + CHUNK_SIZE_WU - 20 || pz < z0 + 20 || pz > z0 + CHUNK_SIZE_WU - 20) {
        continue;
      }

      const surf = getTerrainSurfaceKind(px, pz);
      if (surf === 'water' || surf === 'canal') continue;
      if (overlapsAnyRoad(px, pz, 8, roads) || overlapsAnyBuilding(px, pz, 14, buildings)) continue;

      const py = getBaseTerrainHeight(px, pz);
      const rotY = r.orientation === 'h' ? (side < 0 ? 0 : Math.PI) : side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      const roll = rng.next();
      let kind: StreetPropKind;
      let colorHex: number;

      if (roll < 0.12 && r.roadClass === 'arterial') {
        kind = 'bus_stop';
        colorHex = 0x1b5c8c; // 1987 MTC blue shelter roof
      } else if (roll < 0.28) {
        kind = 'bench';
        colorHex = 0x6b4c35;
      } else if (roll < 0.44) {
        kind = 'bin';
        colorHex = 0x2e6e48;
      } else if (roll < 0.56) {
        kind = 'transformer';
        colorHex = 0x626b73;
      } else if (roll < 0.74) {
        kind = 'hand_cart';
        colorHex = 0x7d5533;
      } else {
        kind = 'parked_cycle';
        colorHex = CYCLE_HEX[rng.int(0, CYCLE_HEX.length - 1)];
      }

      streetProps.push({ kind, x: px, y: py, z: pz, rotY, colorHex });
    }
  }

  // 2. Banyan / Neem shade trees on urban courtyards & hillside grass
  for (let tries = 0; tries < maxTrees * 3 && shadeTrees.length < maxTrees; tries++) {
    const tx = x0 + rng.range(48, CHUNK_SIZE_WU - 48);
    const tz = z0 + rng.range(48, CHUNK_SIZE_WU - 48);
    const surf = getTerrainSurfaceKind(tx, tz);
    if (surf === 'water' || surf === 'canal' || surf === 'sand' || surf === 'harbour') continue;
    if (overlapsAnyRoad(tx, tz, 28, roads) || overlapsAnyBuilding(tx, tz, 30, buildings)) continue;

    shadeTrees.push({
      x: tx,
      y: getBaseTerrainHeight(tx, tz),
      z: tz,
      scale: rng.range(0.82, 1.38),
      rotY: rng.range(0, Math.PI * 2),
      canopyHex: NEEM_CANOPY_HEX[rng.int(0, NEEM_CANOPY_HEX.length - 1)],
    });
  }

  // 3. Coastal shrubs & beach dune grass tufts
  for (let tries = 0; tries < (maxShrubs + maxGrass) * 2; tries++) {
    if (shrubs.length >= maxShrubs && beachGrass.length >= maxGrass) break;
    const fx = x0 + rng.range(30, CHUNK_SIZE_WU - 30);
    const fz = z0 + rng.range(30, CHUNK_SIZE_WU - 30);
    const surf = getTerrainSurfaceKind(fx, fz);
    if (surf === 'water' || surf === 'canal' || surf === 'harbour') continue;
    if (overlapsAnyRoad(fx, fz, 14, roads) || overlapsAnyBuilding(fx, fz, 14, buildings)) continue;

    const fy = getBaseTerrainHeight(fx, fz);
    if (surf === 'sand' || surf === 'promenade') {
      if (beachGrass.length < maxGrass && fy > 1.5) {
        beachGrass.push({
          x: fx,
          y: fy,
          z: fz,
          scaleX: rng.range(0.75, 1.45),
          scaleY: rng.range(0.7, 1.35),
          rotY: rng.range(0, Math.PI * 2),
          colorHex: GRASS_HEX[rng.int(0, GRASS_HEX.length - 1)],
        });
      }
    } else if (shrubs.length < maxShrubs) {
      shrubs.push({
        x: fx,
        y: fy,
        z: fz,
        scaleX: rng.range(0.8, 1.4),
        scaleY: rng.range(0.75, 1.25),
        rotY: rng.range(0, Math.PI * 2),
        colorHex: SHRUB_HEX[rng.int(0, SHRUB_HEX.length - 1)],
      });
    }
  }

  return { shadeTrees, shrubs, beachGrass, streetProps };
}
