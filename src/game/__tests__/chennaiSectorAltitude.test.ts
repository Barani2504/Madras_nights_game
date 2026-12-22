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
  it('audits all 8 sectors (Z0–Z7) and confirms every sector passes real MSL & tight datum checks', () => {
    expect(CHENNAI_SECTOR_ELEVATION_PROFILES.length).toBe(8);
    const report = auditAllChennaiSectors(1.35);
    expect(report.length).toBe(8);
    for (const entry of report) {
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
    // Tree roots sink below unified ground level so zero trees float
    expect(CHENNAI_LAYER_Y.treeRootY).toBeLessThan(0);
    // Sidewalk sits cleanly between collector & arterial road surfaces
    expect(CHENNAI_LAYER_Y.sidewalkSurface).toBeGreaterThan(CHENNAI_LAYER_Y.collectorRoad);
    expect(CHENNAI_LAYER_Y.sidewalkSurface).toBeLessThan(CHENNAI_LAYER_Y.arterialRoad);
  });

  it('matches real Chennai topography: St. Thomas Mount > Anna Nagar > Marina Beach & Velachery marsh', () => {
    const marina = sampleChennaiSectorMslMeters(13.0499, 80.2824);
    const velachery = sampleChennaiSectorMslMeters(12.978, 80.221);
    const annaNagar = sampleChennaiSectorMslMeters(13.085, 80.2101);
    const mount = sampleChennaiSectorMslMeters(ST_THOMAS_MOUNT.lat, ST_THOMAS_MOUNT.lon);

    expect(marina).toBeLessThan(5.0);
    expect(velachery).toBeLessThan(7.0);
    expect(annaNagar).toBeGreaterThan(marina);
    expect(mount).toBeGreaterThan(50.0);
    expect(getChennaiRoadSurfaceY('arterial', 24)).toBe(CHENNAI_LAYER_Y.arterialRoad);
    expect(getChennaiRoadSurfaceY('collector', 14)).toBe(CHENNAI_LAYER_Y.collectorRoad);
    expect(getChennaiRoadSurfaceY('local', 8)).toBe(CHENNAI_LAYER_Y.localStreet);
    expect(getChennaiRoadSurfaceY('local', 4)).toBe(CHENNAI_LAYER_Y.localLane);
    expect(Number.isFinite(sampleChennaiGroundY(0, 0, 1.35))).toBe(true);
  });
});
