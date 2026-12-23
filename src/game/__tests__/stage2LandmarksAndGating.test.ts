import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CHENNAI_LANDMARKS,
  LANDMARK_BY_ID,
  detectOsmDensityGaps,
  getDistrictPropAnchors,
  getLandmarksByZone,
  resolveLandmarkWorld,
} from '../world/landmarks';
import {
  filterLandmarksForPeriod,
  getPeriodStreetTrafficPool,
  isLandmarkAllowedInPeriod,
  isVehicleAllowedInPeriod,
} from '../world/periodGating';
import { decodeBuildingsLayer, decodeRoadsLayer, parseMng1Binary } from '../world/chennaiGeoLoader';

const GEO_DIR = path.resolve(process.cwd(), 'public/geo');

function readMng1(name: string) {
  const raw = fs.readFileSync(path.join(GEO_DIR, name));
  return parseMng1Binary(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
}

describe('Stage 2 — Landmark Registry, Zone Content, OSM Gap Detection & Period Gating', () => {
  it('populates Z2, Z6, and Z7 with real WGS-84 landmarks and district props', () => {
    expect(CHENNAI_LANDMARKS.length).toBeGreaterThanOrEqual(30);
    for (const lm of CHENNAI_LANDMARKS) {
      expect(lm.lat).toBeGreaterThanOrEqual(12.8);
      expect(lm.lat).toBeLessThanOrEqual(13.26);
      expect(lm.lon).toBeGreaterThanOrEqual(80.05);
      expect(lm.lon).toBeLessThanOrEqual(80.35);
      expect(lm.source.length).toBeGreaterThan(0);
      expect(resolveLandmarkWorld(lm.id)).not.toBeNull();
    }
    expect(getLandmarksByZone(2, '1987').length).toBeGreaterThanOrEqual(6);
    expect(getLandmarksByZone(6, '2026').length).toBeGreaterThanOrEqual(3);
    expect(getLandmarksByZone(7, '1987').length).toBeGreaterThanOrEqual(2);
    expect(getLandmarksByZone(7, '2026').length).toBeGreaterThanOrEqual(3);

    expect(getDistrictPropAnchors(2, '1987').some((p) => p.kind === 'kattumaram_boats')).toBe(true);
    expect(getDistrictPropAnchors(6, '1987').length).toBe(0);
    expect(getDistrictPropAnchors(6, '2026').some((p) => p.kind === 'it_campus_plaza')).toBe(true);
  });

  it('strictly gates modern flyovers, IT towers, and supercar GLBs out of 1987 street traffic', () => {
    expect(isLandmarkAllowedInPeriod(LANDMARK_BY_ID.lm_lic_building, '1987')).toBe(true);
    expect(isLandmarkAllowedInPeriod(LANDMARK_BY_ID.lm_gemini_flyover, '1987')).toBe(true);
    expect(isLandmarkAllowedInPeriod(LANDMARK_BY_ID.lm_kathipara_cloverleaf, '1987')).toBe(false);
    expect(isLandmarkAllowedInPeriod(LANDMARK_BY_ID.lm_kathipara_cloverleaf, '2026')).toBe(true);
    expect(isLandmarkAllowedInPeriod(LANDMARK_BY_ID.lm_koyambedu_parclo, '1987')).toBe(false);
    expect(isLandmarkAllowedInPeriod(LANDMARK_BY_ID.lm_tidel_park, '1987')).toBe(false);
    expect(isLandmarkAllowedInPeriod(LANDMARK_BY_ID.lm_tidel_park, '2026')).toBe(true);

    const lms1987 = filterLandmarksForPeriod('1987');
    expect(lms1987.every((l) => l.openingYear <= 1987)).toBe(true);

    const pool1987 = getPeriodStreetTrafficPool('1987');
    expect(pool1987).toContain('vehicle_ambassador');
    expect(pool1987).toContain('veh_classic_motorbike');
    expect(pool1987).not.toContain('veh_porsche_992');
    expect(pool1987).not.toContain('veh_police_harley');
    expect(isVehicleAllowedInPeriod('veh_porsche_992', '1987', false)).toBe(false);
    expect(isVehicleAllowedInPeriod('veh_porsche_992', '1987', true)).toBe(true);
    expect(isVehicleAllowedInPeriod('veh_porsche_992', '2026', false)).toBe(true);
  });

  it('detects real OSM building-vs-road density gaps in Z4 and Z7', () => {
    const roads = decodeRoadsLayer(readMng1('roads.bin'));
    const blds = decodeBuildingsLayer(readMng1('buildings.bin'));
    const rByZ = Array(8).fill(0);
    const bByZ = Array(8).fill(0);
    for (const r of roads) rByZ[r.zoneId ?? 7]++;
    for (const b of blds) bByZ[b.zoneId ?? 7]++;

    const gaps = detectOsmDensityGaps(bByZ, rByZ, 0.85);
    expect(gaps.length).toBe(8);
    expect(gaps[4].needsInfillPatch).toBe(true); // Z4: 1,181 / 3,186
    expect(gaps[7].needsInfillPatch).toBe(true); // Z7: 722 / 3,680
    expect(gaps[1].needsInfillPatch).toBe(false); // Z1: 10,660 / 1,527
  });
});
