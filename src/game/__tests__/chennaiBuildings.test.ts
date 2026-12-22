import { describe, expect, it } from 'vitest';
import {
  CHENNAI_STOREFRONT_NAMES,
  type NearestRoadLookup,
  buildExtrudedOsmBuildings,
} from '../world/chennaiBuildings';
import { getSignboardUvRect } from '../render/chennaiSignage';
import type { OsmBuildingFootprint } from '../world/chennaiGeoLoader';

describe('Chennai Bilingual Storefronts, Signboard Atlas & O(1) Road Lookup', () => {
  it('has 60 bilingual storefront names with English · Tamil separator', () => {
    expect(CHENNAI_STOREFRONT_NAMES.length).toBe(60);
    for (const name of CHENNAI_STOREFRONT_NAMES) {
      expect(name).toContain(' · ');
      const [en, ta] = name.split(' · ');
      expect(en.trim().length).toBeGreaterThan(0);
      expect(ta.trim().length).toBeGreaterThan(0);
    }
  });

  it('maps storefront indices 0..59 into valid non-overlapping [0,1] UV tiles', () => {
    const rects = Array.from({ length: 60 }, (_, i) => getSignboardUvRect(i));
    for (const r of rects) {
      expect(r.u0).toBeGreaterThanOrEqual(0);
      expect(r.v0).toBeGreaterThanOrEqual(0);
      expect(r.u1).toBeLessThanOrEqual(1);
      expect(r.v1).toBeLessThanOrEqual(1);
      expect(r.u1).toBeGreaterThan(r.u0);
      expect(r.v1).toBeGreaterThan(r.v0);
    }
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i];
        const b = rects[j];
        const overlaps = a.u0 < b.u1 && a.u1 > b.u0 && a.v0 < b.v1 && a.v1 > b.v0;
        expect(overlaps).toBe(false);
      }
    }
  });

  it('uses NearestRoadLookup for street-facing yawRad and TNCDBR narrow vs wide caps', () => {
    const fp: OsmBuildingFootprint = {
      centroidX: 100,
      centroidZ: 200,
      heightMeters: 90,
      levels: 28,
      isCore: true,
      pointCount: 4,
      points: new Float32Array([90, 190, 110, 190, 110, 210, 90, 210]),
    };
    const narrowLookup: NearestRoadLookup = () => ({
      widthMeters: 7.5,
      yawRad: 0.72,
      roadClass: 'local',
      name: 'Narrow Lane',
    });
    const wideLookup: NearestRoadLookup = () => ({
      widthMeters: 42,
      yawRad: -0.45,
      roadClass: 'arterial',
      name: 'Anna Salai',
    });

    const [bNarrow] = buildExtrudedOsmBuildings([fp], 1.35, narrowLookup, '1987');
    expect(bNarrow.yawRad).toBeCloseTo(0.72, 4);
    expect(bNarrow.heightWu).toBeLessThanOrEqual(12 * 1.35 + 0.01);
    expect(bNarrow.tncdbrCapApplied).toBe(true);
    expect(bNarrow.nearestRoadClass).toBe('local');

    const [bWide1987] = buildExtrudedOsmBuildings([fp], 1.35, wideLookup, '1987');
    expect(bWide1987.yawRad).toBeCloseTo(-0.45, 4);
    expect(bWide1987.heightWu1987).toBeLessThanOrEqual(54 * 1.35 + 0.01);
    expect(bWide1987.heightWu2026).toBeGreaterThan(bWide1987.heightWu1987);

    const [bWide2026] = buildExtrudedOsmBuildings([fp], 1.35, wideLookup, '2026');
    expect(bWide2026.heightWu).toBeCloseTo(90 * 1.35, 1);
  });
});
