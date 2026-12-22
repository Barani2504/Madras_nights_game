import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseMng1Binary } from '../world/chennaiGeoLoader';
import {
  decodeSlumsLayer,
  generateSlumClusterHuts,
  getSlumAt,
  isPointInSlum,
  isRoadSlumAdjacent,
} from '../world/chennaiSlums';

const SLUMS_BIN = path.resolve(process.cwd(), 'public/geo/slums.bin');

describe('Chennai Informal Settlements / TNSCB Slums Layer (slums.bin)', () => {
  it('contains >= 1 named polygon in Saidapet and decodes cleanly', () => {
    expect(fs.existsSync(SLUMS_BIN)).toBe(true);
    const raw = fs.readFileSync(SLUMS_BIN);
    const ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
    const slums = decodeSlumsLayer(parseMng1Binary(ab));

    expect(slums.length).toBeGreaterThanOrEqual(4);
    const saidapet = slums.filter((s) => /saidapet/i.test(s.locality));
    expect(saidapet.length).toBeGreaterThanOrEqual(1);
    expect(slums.some((s) => /godhamedhu/i.test(s.name))).toBe(true);
    expect(slums.some((s) => /vazhaithoppu/i.test(s.name))).toBe(true);
    expect(slums.some((s) => /kothavalchavadi/i.test(s.name))).toBe(true);

    // Point-in-slum check
    const godh = slums.find((s) => /godhamedhu/i.test(s.name))!;
    expect(isPointInSlum(godh.centroidX, godh.centroidZ, slums)).toBe(true);
    expect(getSlumAt(godh.centroidX, godh.centroidZ, slums)?.name).toBe(godh.name);
    expect(isPointInSlum(godh.maxX + 5000, godh.maxZ + 5000, slums)).toBe(false);

    // Road adjacency check
    const borderingLane = {
      pointCount: 2,
      points: new Float32Array([godh.minX - 15, godh.centroidZ, godh.maxX + 15, godh.centroidZ]),
    };
    const distantRoad = {
      pointCount: 2,
      points: new Float32Array([godh.maxX + 3000, godh.centroidZ, godh.maxX + 3400, godh.centroidZ]),
    };
    expect(isRoadSlumAdjacent(borderingLane, slums)).toBe(true);
    expect(isRoadSlumAdjacent(distantRoad, slums)).toBe(false);

    // Shanty hut cluster generator dimensions & grounding
    const huts = generateSlumClusterHuts(godh, 1.35, 160);
    expect(huts.length).toBeGreaterThan(20);
    expect(huts.every((h) => h.y === 0)).toBe(true);
    expect(huts.every((h) => h.heightM >= 2.2 && h.heightM <= 3.01)).toBe(true);
    expect(huts.every((h) => h.widthM >= 3.0 && h.widthM <= 5.01)).toBe(true);
  });
});
