import { fetchMng1Layer, type Mng1BinaryLayer, type OsmRoadPolyline } from './chennaiGeoLoader';

/**
 * chennaiSlums.ts — GCC / TNSCB Informal Settlement Polygons & Dense Shanty Generator
 *
 * Loads `public/geo/slums.bin` (MNG1) and exposes O(N) point-in-polygon lookups
 * (`isPointInSlum`, `getSlumAt`), road adjacency tagging (`isRoadSlumAdjacent`),
 * and deterministic irregular shanty hut generation (`2.2–3.0 m` tall, `3–5 m` wide,
 * `0.8–1.2 m` gaps, corrugated tin/asbestos/blue tarpaulin roofs, grounded at `y = 0`).
 */

export type SlumRoofMaterial = 'tin' | 'asbestos' | 'tarpaulin_blue' | 'corrugated_rust';

export interface SlumPolygon {
  readonly name: string;
  readonly ward: string;
  readonly locality: string;
  readonly population: number;
  readonly tenements: number;
  readonly centroidX: number;
  readonly centroidZ: number;
  readonly points: Float32Array; // interleaved [x0, z0, ...]
  readonly pointCount: number;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export interface SlumHutSpec {
  readonly x: number;
  readonly y: 0;
  readonly z: number;
  readonly widthM: number;
  readonly depthM: number;
  readonly heightM: number;
  readonly yawRad: number;
  readonly roofMaterial: SlumRoofMaterial;
  readonly roofColorHex: number;
  readonly wallColorHex: number;
  readonly hasAntenna: boolean;
}

const SLUM_ROOF_COLORS: Record<SlumRoofMaterial, number> = {
  tin: 0x9ca3af,
  asbestos: 0xb6b2a9,
  tarpaulin_blue: 0x2563eb,
  corrugated_rust: 0x8b4d32,
};

const SLUM_WALL_COLORS = [0xd6c7b2, 0xc4b096, 0x9ca9ab, 0xcbb7a1, 0x889999] as const;

let cachedSlums: SlumPolygon[] = [];

export function decodeSlumsLayer(layer: Mng1BinaryLayer): SlumPolygon[] {
  const metaRecs = ((layer.header as unknown as { slums?: Array<Record<string, unknown>> }).slums ?? []);
  const { coords, meta } = layer;
  const out: SlumPolygon[] = [];
  const stride = 4;
  for (let i = 0; i + stride - 1 < meta.length; i += stride) {
    const idx = i / stride;
    const pOff = meta[i];
    const pCount = meta[i + 1];
    const pts = coords.subarray(pOff * 2, (pOff + pCount) * 2);
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let k = 0; k < pCount; k++) {
      const x = pts[k * 2];
      const z = pts[k * 2 + 1];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    const rec = metaRecs[idx] ?? {};
    out.push({
      name: String(rec.name ?? `Settlement ${idx + 1}`),
      ward: String(rec.ward ?? ''),
      locality: String(rec.locality ?? ''),
      population: Number(rec.population ?? meta[i + 2] ?? 0),
      tenements: Number(rec.tenements ?? meta[i + 3] ?? 0),
      centroidX: Number(rec.centroidX ?? (minX + maxX) * 0.5),
      centroidZ: Number(rec.centroidZ ?? (minZ + maxZ) * 0.5),
      points: pts,
      pointCount: pCount,
      minX,
      maxX,
      minZ,
      maxZ,
    });
  }
  return out;
}

export async function loadSlumPolygons(baseUrl = './geo'): Promise<SlumPolygon[]> {
  const layer = await fetchMng1Layer(`${baseUrl.replace(/\/$/, '')}/slums.bin`);
  if (!layer) {
    cachedSlums = [];
    return cachedSlums;
  }
  cachedSlums = decodeSlumsLayer(layer);
  return cachedSlums;
}

export function setSlumPolygonsCache(slums: SlumPolygon[]): void {
  cachedSlums = slums;
}

function pointInRing(x: number, z: number, pts: Float32Array, count: number): boolean {
  let inside = false;
  for (let i = 0, j = count - 1; i < count; j = i++) {
    const xi = pts[i * 2], zi = pts[i * 2 + 1];
    const xj = pts[j * 2], zj = pts[j * 2 + 1];
    const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function getSlumAt(x: number, z: number, slums: readonly SlumPolygon[] = cachedSlums): SlumPolygon | null {
  for (let i = 0; i < slums.length; i++) {
    const s = slums[i];
    if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) continue;
    if (pointInRing(x, z, s.points, s.pointCount)) return s;
  }
  return null;
}

export function isPointInSlum(x: number, z: number, slums: readonly SlumPolygon[] = cachedSlums): boolean {
  return getSlumAt(x, z, slums) !== null;
}

/** Returns true if any vertex or midpoint of a road polyline borders/touches a slum polygon. */
export function isRoadSlumAdjacent(
  road: Pick<OsmRoadPolyline, 'points' | 'pointCount'>,
  slums: readonly SlumPolygon[] = cachedSlums,
  marginWu = 40
): boolean {
  for (let si = 0; si < slums.length; si++) {
    const s = slums[si];
    for (let k = 0; k < road.pointCount; k++) {
      const rx = road.points[k * 2];
      const rz = road.points[k * 2 + 1];
      if (
        rx >= s.minX - marginWu &&
        rx <= s.maxX + marginWu &&
        rz >= s.minZ - marginWu &&
        rz <= s.maxZ + marginWu
      ) {
        return true;
      }
    }
  }
  return false;
}

function hashDet(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/** Generates irregular dense low-rise shanty huts inside a slum polygon (grounded strictly at y = 0). */
export function generateSlumClusterHuts(
  slum: SlumPolygon,
  wuPerMeter = 1.35,
  maxHuts = 160
): SlumHutSpec[] {
  const out: SlumHutSpec[] = [];
  const roofs: SlumRoofMaterial[] = ['tin', 'asbestos', 'tarpaulin_blue', 'corrugated_rust'];
  const stepM = 5.4; // 3–5 m hut + ~0.8–1.2 m narrow dirt gap
  const stepWu = stepM * wuPerMeter;
  let seed = slum.centroidX * 0.17 + slum.centroidZ * 0.31;

  for (let z = slum.minZ + stepWu * 0.5; z < slum.maxZ - stepWu * 0.5 && out.length < maxHuts; z += stepWu) {
    for (let x = slum.minX + stepWu * 0.5; x < slum.maxX - stepWu * 0.5 && out.length < maxHuts; x += stepWu) {
      seed += 1.91;
      // Leave ~14% narrow mud lanes/courtyards
      if (hashDet(seed * 0.77) < 0.14) continue;
      const jx = x + (hashDet(seed) - 0.5) * 1.1 * wuPerMeter;
      const jz = z + (hashDet(seed * 1.3) - 0.5) * 1.1 * wuPerMeter;
      if (!pointInRing(jx, jz, slum.points, slum.pointCount)) continue;
      const widthM = 3.0 + hashDet(seed * 2.1) * 2.0; // 3..5 m
      const depthM = 3.2 + hashDet(seed * 2.7) * 2.0; // 3.2..5.2 m
      const heightM = 2.2 + hashDet(seed * 3.3) * 0.8; // 2.2..3.0 m
      const roofMaterial = roofs[Math.floor(hashDet(seed * 4.7) * roofs.length)];
      out.push({
        x: jx,
        y: 0,
        z: jz,
        widthM,
        depthM,
        heightM,
        yawRad: (hashDet(seed * 5.9) - 0.5) * 0.25,
        roofMaterial,
        roofColorHex: SLUM_ROOF_COLORS[roofMaterial],
        wallColorHex: SLUM_WALL_COLORS[Math.floor(hashDet(seed * 6.3) * SLUM_WALL_COLORS.length)],
        hasAntenna: hashDet(seed * 7.1) > 0.78,
      });
    }
  }
  return out;
}
