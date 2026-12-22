import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CHENNAI_MAJOR_CORRIDORS, GCC_ROAD_INVENTORY } from '../world/chennaiPeriodData';
import { decodeRoadsLayer, parseMng1Binary } from '../world/chennaiGeoLoader';
import {
  generateBrrBusShelters,
  generateGccStreetInfill,
  selectBrrRoads,
} from '../world/chennaiStreetInfill';

const ROADS_BIN = path.resolve(process.cwd(), 'public/geo/roads.bin');

describe('Greater Chennai Major Corridors & GCC Municipal Road Network', () => {
  it('matches official PDF lengths and widths for ORR, Bypass, OMR, GWT, GNT, and Mount-Poonamallee', () => {
    const byId = new Map(CHENNAI_MAJOR_CORRIDORS.map((c) => [c.id, c]));

    const orr = byId.get('chennai_orr')!;
    expect(orr.lengthKm).toBeGreaterThanOrEqual(62.0);
    expect(orr.lengthKm).toBeLessThanOrEqual(62.3);
    expect(orr.widthMeters).toBe(122);

    const bypass = byId.get('chennai_bypass')!;
    expect(bypass.lengthKm).toBeCloseTo(32.0, 1);

    const omr = byId.get('omr_it_expressway')!;
    expect(omr.lengthKm).toBeCloseTo(45.0, 1);
    expect(omr.lanes).toBe(6);

    const gwt = byId.get('gwt_nh4')!;
    expect(gwt.lengthKm).toBeCloseTo(13.8, 1);
    expect(gwt.widthMeters).toBeGreaterThanOrEqual(12);
    expect(gwt.widthMeters).toBeLessThanOrEqual(35);

    const gnt = byId.get('gnt_nh5')!;
    expect(gnt.lengthKm).toBeCloseTo(10.7, 1);

    const sh55 = byId.get('mount_poonamallee_sh55')!;
    expect(sh55.lengthKm).toBeGreaterThanOrEqual(11);
    expect(sh55.lengthKm).toBeLessThanOrEqual(16);

    const radial = byId.get('pallavaram_thoraipakkam')!;
    expect(radial.widthMeters).toBe(61);
  });

  it('reaches >= 30,000 road segments with OSM + GCC infill and >= 400 BRR corridors', () => {
    expect(fs.existsSync(ROADS_BIN)).toBe(true);
    const raw = fs.readFileSync(ROADS_BIN);
    const ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
    const osmRoads = decodeRoadsLayer(parseMng1Binary(ab));

    const { infill, summary } = generateGccStreetInfill({
      osmRoads,
      wuPerMeter: 1.35,
      targetTotalSegments: 32_000,
    });

    expect(summary.totalSegments).toBeGreaterThanOrEqual(30_000);
    expect(summary.infillSegments).toBe(infill.length);
    expect(summary.brrCount).toBeGreaterThanOrEqual(400);

    const brr = selectBrrRoads(osmRoads);
    const shelters = generateBrrBusShelters(brr, 1.35);
    expect(shelters.length).toBeGreaterThanOrEqual(400);
    expect(shelters.length).toBeLessThanOrEqual(GCC_ROAD_INVENTORY.baseline.busSheltersTotal);
  });

  it('includes >30.5 m corridor widths and all verified Chennai named corridors in roads.bin', () => {
    const raw = fs.readFileSync(ROADS_BIN);
    const ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
    const osmRoads = decodeRoadsLayer(parseMng1Binary(ab));

    expect(osmRoads.some((r) => r.widthMeters >= 30.5)).toBe(true);
    const names = osmRoads.map((r) => r.name);
    const required = [
      /ORR/i,
      /OMR|Rajiv Gandhi/i,
      /GST|Grand Southern Trunk/i,
      /GWT|Poonamallee High/i,
      /GNT|Grand Northern Trunk/i,
      /SH-55|Mount.{0,5}Poonamallee/i,
      /Thiruvottiyur High/i,
      /NSC Bose/i,
      /Gandhi-Irwin/i,
      /Jawaharlal Nehru/i,
    ];
    for (const rx of required) {
      expect(names.some((n) => rx.test(n))).toBe(true);
    }
  });
});
