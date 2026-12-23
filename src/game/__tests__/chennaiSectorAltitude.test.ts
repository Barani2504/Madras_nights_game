import { describe, expect, it } from 'vitest';
import {
  CHENNAI_LAYER_Y,
  CHENNAI_SECTOR_ELEVATION_PROFILES,
  ST_THOMAS_MOUNT,
  auditAllChennaiSectors,
  getChennaiRoadSurfaceY,
  sampleChennaiGroundY,
  sampleChennaiSectorMslMeters,
} from '../world/chennaiSectorElevation';

describe('Greater Chennai Sector-by-Sector Elevation & Unified Altitude Datum (Z0–Z7)', () => {
  it('strictly calibrates every sector Z0..Z7 inside its documented real-world MSL range (0 m fudge)', () => {
    expect(CHENNAI_SECTOR_ELEVATION_PROFILES.length).toBe(8);
    const report = auditAllChennaiSectors(1.35);
    expect(report.length).toBe(8);
    for (const entry of report) {
      expect(
        entry.sampledMslM,
        `${entry.code} (${entry.name}) expected [${entry.expectedMinM}, ${entry.expectedMaxM}] m, got ${entry.sampledMslM} m`
      ).toBeGreaterThanOrEqual(entry.expectedMinM);
      expect(
        entry.sampledMslM,
        `${entry.code} (${entry.name}) expected [${entry.expectedMinM}, ${entry.expectedMaxM}] m, got ${entry.sampledMslM} m`
      ).toBeLessThanOrEqual(entry.expectedMaxM);
      expect(entry.passed).toBe(true);
      expect(entry.maxGapFromLandBaseWu).toBeLessThanOrEqual(1.25);
      expect(entry.arterialRoadYWu).toBe(CHENNAI_LAYER_Y.arterialRoad);
    }
  });

  it('enforces strict monotonic vertical layer stacking with zero floating gaps', () => {
    expect(CHENNAI_LAYER_Y.seaLevel).toBeLessThan(CHENNAI_LAYER_Y.riverWater);
    expect(CHENNAI_LAYER_Y.riverWater).toBeLessThan(CHENNAI_LAYER_Y.buildingSinkBottom);
    expect(CHENNAI_LAYER_Y.buildingSinkBottom).toBeLessThan(CHENNAI_LAYER_Y.landBase);
    expect(CHENNAI_LAYER_Y.landBase).toBeLessThan(CHENNAI_LAYER_Y.landuseResidential);
    expect(CHENNAI_LAYER_Y.landuseResidential).toBeLessThan(CHENNAI_LAYER_Y.landuseCommercial);
    expect(CHENNAI_LAYER_Y.landuseCommercial).toBeLessThan(CHENNAI_LAYER_Y.landuseIndustrial);
    expect(CHENNAI_LAYER_Y.landuseIndustrial).toBeLessThan(CHENNAI_LAYER_Y.landusePark);
    expect(CHENNAI_LAYER_Y.landusePark).toBeLessThan(CHENNAI_LAYER_Y.slumMudPad);
    expect(CHENNAI_LAYER_Y.slumMudPad).toBeLessThan(CHENNAI_LAYER_Y.localLane);
    expect(CHENNAI_LAYER_Y.localLane).toBeLessThan(CHENNAI_LAYER_Y.localStreet);
    expect(CHENNAI_LAYER_Y.localStreet).toBeLessThan(CHENNAI_LAYER_Y.collectorRoad);
    expect(CHENNAI_LAYER_Y.collectorRoad).toBeLessThan(CHENNAI_LAYER_Y.arterialRoad);
    expect(CHENNAI_LAYER_Y.arterialRoad).toBeLessThan(CHENNAI_LAYER_Y.crosswalkSurface);
    expect(CHENNAI_LAYER_Y.treeRootY).toBeLessThan(0);
    expect(CHENNAI_LAYER_Y.sidewalkSurface).toBeGreaterThan(CHENNAI_LAYER_Y.collectorRoad);
    expect(CHENNAI_LAYER_Y.sidewalkSurface).toBeLessThan(CHENNAI_LAYER_Y.arterialRoad);
  });

  it('matches real Chennai topography: St. Thomas Mount (60 m), Guindy plateau (10–15 m), Velachery marsh (2–5 m), Marina Beach', () => {
    const marina = sampleChennaiSectorMslMeters(13.0499, 80.2824);
    const velachery = sampleChennaiSectorMslMeters(12.978, 80.221);
    const guindy = sampleChennaiSectorMslMeters(13.0067, 80.2206);
    const annaNagar = sampleChennaiSectorMslMeters(13.085, 80.2101);
    const tNagar = sampleChennaiSectorMslMeters(13.0418, 80.2341);
    const georgeTown = sampleChennaiSectorMslMeters(13.0955, 80.2835);
    const egmore = sampleChennaiSectorMslMeters(13.0794, 80.2567);
    const mount = sampleChennaiSectorMslMeters(ST_THOMAS_MOUNT.lat, ST_THOMAS_MOUNT.lon);

    expect(marina).toBeGreaterThanOrEqual(1.0);
    expect(marina).toBeLessThanOrEqual(4.5);
    expect(georgeTown).toBeGreaterThanOrEqual(3.0);
    expect(georgeTown).toBeLessThanOrEqual(6.0);
    expect(egmore).toBeGreaterThanOrEqual(4.5);
    expect(egmore).toBeLessThanOrEqual(8.0);
    expect(tNagar).toBeGreaterThanOrEqual(8.5);
    expect(tNagar).toBeLessThanOrEqual(12.5);
    expect(annaNagar).toBeGreaterThanOrEqual(9.5);
    expect(annaNagar).toBeLessThanOrEqual(14.5);
    expect(guindy).toBeGreaterThanOrEqual(10.0);
    expect(guindy).toBeLessThanOrEqual(15.0);
    expect(velachery).toBeGreaterThanOrEqual(2.0);
    expect(velachery).toBeLessThanOrEqual(5.0);
    expect(mount).toBeGreaterThanOrEqual(58.0);
    expect(mount).toBeLessThanOrEqual(62.0);

    expect(getChennaiRoadSurfaceY('arterial', 24)).toBe(CHENNAI_LAYER_Y.arterialRoad);
    expect(getChennaiRoadSurfaceY('collector', 14)).toBe(CHENNAI_LAYER_Y.collectorRoad);
    expect(getChennaiRoadSurfaceY('local', 8)).toBe(CHENNAI_LAYER_Y.localStreet);
    expect(getChennaiRoadSurfaceY('local', 4)).toBe(CHENNAI_LAYER_Y.localLane);
    expect(Number.isFinite(sampleChennaiGroundY(0, 0, 1.35))).toBe(true);
  });
});
