import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CHENNAI_METRO_LINES,
  computeMetroFareInr,
  findNearestMetroStation,
  getMetroNetworkForPeriod,
  getOperationalMetroLines,
  getUnderConstructionMetroLines,
  getUniqueOperationalStationCount,
} from '../world/chennaiMetroData';
import { decodeMetroLayer, parseMng1Binary } from '../world/chennaiGeoLoader';
import { chennaiLatLonToMacroWorld } from '../world/worldCoords';
import { MODERN_2026_MISSIONS } from '../missions';

const METRO_BIN = path.resolve(process.cwd(), 'public/geo/metro.bin');

describe('Chennai Metro (Phase 1 Operational & Phase 2 Under Construction)', () => {
  it('models Blue Line (26), Green Line (17), 41 unique stations, and Central/Alandur interchanges', () => {
    const op = getOperationalMetroLines('2026');
    const blue = op.find((l) => l.id === 'blue');
    const green = op.find((l) => l.id === 'green');
    expect(blue).toBeDefined();
    expect(green).toBeDefined();
    expect(blue!.stations.length).toBe(26);
    expect(green!.stations.length).toBe(17);
    expect(getUniqueOperationalStationCount('2026')).toBe(41);

    expect(blue!.stations.some((s) => s.name === 'Chennai Central' && s.interchange)).toBe(true);
    expect(green!.stations.some((s) => s.name === 'Chennai Central' && s.interchange)).toBe(true);
    expect(blue!.stations.some((s) => s.name.includes('Alandur') && s.interchange)).toBe(true);
    expect(green!.stations.some((s) => s.name.includes('Alandur') && s.interchange)).toBe(true);
  });

  it('includes Phase 2 Corridors 3, 4, and 5 marked under_construction', () => {
    const uc = getUnderConstructionMetroLines('2026');
    expect(uc.map((l) => l.id)).toEqual(['corridor3', 'corridor4', 'corridor5']);
    expect(uc.every((l) => l.status === 'under_construction')).toBe(true);
    expect(CHENNAI_METRO_LINES.length).toBe(5);
  });

  it('has zero metro lines or stations in 1987 default mode', () => {
    expect(getMetroNetworkForPeriod('1987')).toEqual([]);
    expect(getUniqueOperationalStationCount('1987')).toBe(0);
    const central = chennaiLatLonToMacroWorld(13.0818, 80.2735);
    expect(findNearestMetroStation(central.x, central.z, '1987')).toBeNull();
  });

  it('finds nearest operational station and computes fare in 2026 mode', () => {
    const central = chennaiLatLonToMacroWorld(13.0818, 80.2735);
    const match = findNearestMetroStation(central.x, central.z, '2026');
    expect(match).not.toBeNull();
    expect(match!.station.name).toBe('Chennai Central');
    expect(computeMetroFareInr(1)).toBe(10);
    expect(computeMetroFareInr(15)).toBe(50);
    expect(MODERN_2026_MISSIONS.some((m) => m.id === 'm2026_blue_line_run')).toBe(true);
  });

  it('validates compiled public/geo/metro.bin alignment within 200 m of canonical coords', () => {
    expect(fs.existsSync(METRO_BIN)).toBe(true);
    const raw = fs.readFileSync(METRO_BIN);
    const ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
    const layer = parseMng1Binary(ab);
    const decoded = decodeMetroLayer(layer);
    expect(decoded.lines.length).toBe(5);
    expect(decoded.stations.length).toBeGreaterThanOrEqual(41);

    const wuPerM = layer.header.wuPerMeter || 1.35;
    for (const st of decoded.stations) {
      const expected = chennaiLatLonToMacroWorld(st.lat, st.lon);
      const distM = Math.hypot(st.x - expected.x, st.z - expected.z) / wuPerM;
      expect(distM).toBeLessThan(200);
    }
  });
});
