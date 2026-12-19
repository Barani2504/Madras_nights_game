import type { OsmLandusePolygon, OsmRoadPolyline, OsmWaterFeature } from './chennaiGeoLoader';

/**
 * chennaiVegetation.ts — Deterministic Greater Chennai Botanical Placement
 *
 * Scatters 4 iconic Chennai species across real OSM geometry for low-draw-call instancing:
 *   - coconut_palm : along the Bay of Bengal / Marina Beach coast
 *   - banyan       : inside parks, forests, and recreation grounds
 *   - gulmohar     : crimson flame-of-the-forest boulevard trees along arterials
 *   - neem         : shade canopy along parks & collector avenues
 */

export type ChennaiTreeSpecies = 'coconut_palm' | 'banyan' | 'gulmohar' | 'neem';

export interface MacroTreePlacement {
  x: number;
  z: number;
  scale: number;
  yaw: number;
  species: ChennaiTreeSpecies;
  tintHex: number;
}

export interface MacroVegetationPlan {
  coconut_palm: MacroTreePlacement[];
  banyan: MacroTreePlacement[];
  gulmohar: MacroTreePlacement[];
  neem: MacroTreePlacement[];
  totalCount: number;
}

function seededRand(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function buildChennaiVegetationPlan(params: {
  water: readonly OsmWaterFeature[];
  landuse: readonly OsmLandusePolygon[];
  roads: readonly OsmRoadPolyline[];
  wuPerMeter: number;
  maxTreesPerSpecies?: number;
}): MacroVegetationPlan {
  const { water, landuse, roads, wuPerMeter, maxTreesPerSpecies = 650 } = params;
  const plan: MacroVegetationPlan = {
    coconut_palm: [],
    banyan: [],
    gulmohar: [],
    neem: [],
    totalCount: 0,
  };

  let seed = 101;
  const nextRand = () => seededRand(++seed * 1.13);

  // 1. Coconut palms hugging the Marina / Bay of Bengal coastline strip
  const palmTints = [0x3d7c3f, 0x4b8e47, 0x2f6934];
  for (let wi = 0; wi < water.length && plan.coconut_palm.length < maxTreesPerSpecies; wi++) {
    const w = water[wi];
    if (w.kind !== 'coastline' || w.pointCount < 2) continue;
    for (let i = 0; i < w.pointCount - 1 && plan.coconut_palm.length < maxTreesPerSpecies; i++) {
      const x0 = w.points[i * 2];
      const z0 = w.points[i * 2 + 1];
      const x1 = w.points[(i + 1) * 2];
      const z1 = w.points[(i + 1) * 2 + 1];
      const len = Math.hypot(x1 - x0, z1 - z0);
      const step = Math.max(24 * wuPerMeter, 28);
      const count = Math.min(8, Math.floor(len / step));
      for (let k = 0; k < count && plan.coconut_palm.length < maxTreesPerSpecies; k++) {
        const t = (k + nextRand() * 0.7) / Math.max(1, count);
        // Offset inland (westward -X on Chennai's eastern coast)
        const inland = (40 + nextRand() * 68) * wuPerMeter;
        plan.coconut_palm.push({
          x: x0 + (x1 - x0) * t - inland,
          z: z0 + (z1 - z0) * t + (nextRand() - 0.5) * 18,
          scale: 0.85 + nextRand() * 0.55,
          yaw: nextRand() * Math.PI * 2,
          species: 'coconut_palm',
          tintHex: palmTints[Math.floor(nextRand() * palmTints.length)],
        });
      }
    }
  }

  // 2. Banyan & neem groves inside parks, forests, grass, and recreation grounds
  const banyanTints = [0x2c5e31, 0x356d39, 0x264e29];
  const neemTints = [0x3c7542, 0x4b8749, 0x2f6037];
  for (let pi = 0; pi < landuse.length; pi++) {
    const p = landuse[pi];
    if (
      p.kind !== 'park' &&
      p.kind !== 'forest' &&
      p.kind !== 'grass' &&
      p.kind !== 'recreation_ground'
    ) {
      continue;
    }
    if (p.pointCount < 3) continue;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let k = 0; k < p.pointCount; k++) {
      const px = p.points[k * 2];
      const pz = p.points[k * 2 + 1];
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
    }
    const w = maxX - minX;
    const d = maxZ - minZ;
    if (w < 25 || d < 25) continue;
    const areaCount = Math.min(p.kind === 'forest' ? 14 : 6, Math.max(1, Math.floor((w * d) / 48_000)));
    for (let t = 0; t < areaCount; t++) {
      const x = minX + (0.15 + nextRand() * 0.7) * w;
      const z = minZ + (0.15 + nextRand() * 0.7) * d;
      if (nextRand() < 0.42 && plan.banyan.length < maxTreesPerSpecies) {
        plan.banyan.push({
          x,
          z,
          scale: 0.9 + nextRand() * 0.55,
          yaw: nextRand() * Math.PI * 2,
          species: 'banyan',
          tintHex: banyanTints[Math.floor(nextRand() * banyanTints.length)],
        });
      } else if (plan.neem.length < maxTreesPerSpecies) {
        plan.neem.push({
          x,
          z,
          scale: 0.8 + nextRand() * 0.45,
          yaw: nextRand() * Math.PI * 2,
          species: 'neem',
          tintHex: neemTints[Math.floor(nextRand() * neemTints.length)],
        });
      }
    }
  }

  // 3. Gulmohar & neem avenue trees flanking arterial & collector boulevards
  const gulmoharTints = [0xc9412d, 0xd95732, 0xb8362a];
  for (let ri = 0; ri < roads.length; ri++) {
    const rd = roads[ri];
    if (rd.roadClass !== 'arterial' && rd.roadClass !== 'collector') continue;
    if (rd.pointCount < 2) continue;
    const x0 = rd.points[0];
    const z0 = rd.points[1];
    const x1 = rd.points[2];
    const z1 = rd.points[3];
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 45 * wuPerMeter) continue;
    const rx = -dz / len;
    const rz = dx / len;
    const sideOffset = (Math.max(rd.widthMeters * 0.58, rd.roadClass === 'arterial' ? 13 : 8) + 4.5) * wuPerMeter;
    const side = nextRand() > 0.5 ? 1 : -1;
    const tx = (x0 + x1) * 0.5 + rx * sideOffset * side;
    const tz = (z0 + z1) * 0.5 + rz * sideOffset * side;

    if (rd.roadClass === 'arterial' && plan.gulmohar.length < maxTreesPerSpecies) {
      plan.gulmohar.push({
        x: tx,
        z: tz,
        scale: 0.82 + nextRand() * 0.36,
        yaw: nextRand() * Math.PI * 2,
        species: 'gulmohar',
        tintHex: gulmoharTints[Math.floor(nextRand() * gulmoharTints.length)],
      });
    } else if (plan.neem.length < maxTreesPerSpecies && nextRand() > 0.6) {
      plan.neem.push({
        x: tx,
        z: tz,
        scale: 0.78 + nextRand() * 0.34,
        yaw: nextRand() * Math.PI * 2,
        species: 'neem',
        tintHex: neemTints[Math.floor(nextRand() * neemTints.length)],
      });
    }
  }

  plan.totalCount =
    plan.coconut_palm.length +
    plan.banyan.length +
    plan.gulmohar.length +
    plan.neem.length;
  return plan;
}
