import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MITER_CLAMP,
  GEOJSON_CHUNK_SIZE_M,
  GEOJSON_LAYER_Y,
  classifyGeoJsonRoad,
  computeMiterNormals,
  parseChennaiGeoJsonSlice,
  projectLonLat,
  resolveGeoJsonBuildingHeightM,
  type RawGeoJsonCollection,
} from '../world/chennaiGeoJsonCore';

describe('Real OpenStreetMap GeoJSON Chennai City Generator (Three.js)', () => {
  it('projects equirectangular lon/lat with East = +X and North = -Z', () => {
    const oLon = 80.281;
    const oLat = 13.0465;
    const pEast = projectLonLat(oLon + 0.01, oLat, oLon, oLat);
    const pNorth = projectLonLat(oLon, oLat + 0.01, oLon, oLat);
    expect(pEast.x).toBeGreaterThan(1000);
    expect(Math.abs(pEast.z)).toBeLessThan(1e-6);
    expect(pNorth.z).toBeLessThan(-1100);
    expect(Math.abs(pNorth.x)).toBeLessThan(1e-6);
  });

  it('enforces exact road width classes and non-z-fighting vertical layer offsets', () => {
    expect(classifyGeoJsonRoad('primary')).toEqual({
      cls: 'primary',
      carriagewayM: 16,
      medianM: 1.4,
      sidewalkM: 2.2,
    });
    expect(classifyGeoJsonRoad('trunk').medianM).toBe(1.4);
    expect(classifyGeoJsonRoad('secondary').carriagewayM).toBe(11);
    expect(classifyGeoJsonRoad('tertiary').sidewalkM).toBe(2.2);
    expect(classifyGeoJsonRoad('residential')).toEqual({
      cls: 'residential',
      carriagewayM: 7,
      medianM: 0,
      sidewalkM: 1.5,
    });
    expect(GEOJSON_LAYER_Y.ground).toBe(0);
    expect(GEOJSON_LAYER_Y.asphalt).toBe(0.03);
    expect(GEOJSON_LAYER_Y.markings).toBe(0.045);
    expect(GEOJSON_LAYER_Y.sidewalk).toBe(0.16);
    expect(GEOJSON_LAYER_Y.median).toBe(0.18);
    expect(GEOJSON_CHUNK_SIZE_M).toBe(200);
  });

  it('clamps miter joins to <= 2.0 on sharp hairpin junctions', () => {
    const pts = [
      { x: 0, z: 0 },
      { x: 10, z: 0 },
      { x: 0.5, z: 0.4 },
    ];
    const miters = computeMiterNormals(pts, DEFAULT_MITER_CLAMP);
    for (const m of miters) {
      expect(Math.hypot(m.x, m.z)).toBeLessThanOrEqual(DEFAULT_MITER_CLAMP + 1e-6);
    }
  });

  it('resolves building height in exact precedence: height tag -> levels*3.2 -> deterministic hash', () => {
    expect(resolveGeoJsonBuildingHeightM({ height: '22.5m', 'building:levels': 3 }, 'w1', false)).toBe(22.5);
    expect(resolveGeoJsonBuildingHeightM({ 'building:levels': '4' }, 'w2', false)).toBeCloseTo(12.8, 3);
    const hMajor = resolveGeoJsonBuildingHeightM({}, 'way/123456', true);
    const hRes = resolveGeoJsonBuildingHeightM({}, 'way/123456', false);
    expect(hMajor).toBeGreaterThanOrEqual(10);
    expect(hMajor).toBeLessThanOrEqual(18);
    expect(hRes).toBeGreaterThanOrEqual(6.5);
    expect(hRes).toBeLessThanOrEqual(12);
    expect(resolveGeoJsonBuildingHeightM({}, 'way/123456', true)).toBe(hMajor);
  });

  it('skips degenerate buildings with area < 12 m² and preserves courtyard holes', () => {
    const fc: RawGeoJsonCollection = {
      properties: { originLon: 80.281, originLat: 13.0465 },
      features: [
        {
          id: 'tiny',
          properties: { building: 'yes' },
          geometry: {
            type: 'Polygon',
            coordinates: [[[80.281, 13.0465], [80.28102, 13.0465], [80.28102, 13.04652], [80.281, 13.04652], [80.281, 13.0465]]],
          },
        },
        {
          id: 'courtyard',
          properties: { building: 'yes', 'building:levels': 3 },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [[80.281, 13.0465], [80.2813, 13.0465], [80.2813, 13.0468], [80.281, 13.0468], [80.281, 13.0465]],
              [[80.28108, 13.04658], [80.28122, 13.04658], [80.28122, 13.04672], [80.28108, 13.04672], [80.28108, 13.04658]],
            ],
          },
        },
      ],
    };
    const res = parseChennaiGeoJsonSlice(fc);
    expect(res.buildingsSkipped).toBe(1);
    expect(res.buildings.length).toBe(1);
    expect(res.buildings[0].holes.length).toBe(1);
    expect(res.buildings[0].heightM).toBeCloseTo(9.6, 3);
  });

  it('parses real data/chennai_slice.geojson and finds valid branching tree GLBs', () => {
    const geoPath = path.resolve(process.cwd(), 'data/chennai_slice.geojson');
    const fc = JSON.parse(fs.readFileSync(geoPath, 'utf8')) as RawGeoJsonCollection;
    const parsed = parseChennaiGeoJsonSlice(fc);
    expect(parsed.roadSegmentCount).toBeGreaterThan(1000);
    expect(parsed.buildings.length).toBeGreaterThan(5000);
    expect(parsed.chunkKeys.length).toBeGreaterThan(100);
    expect(parsed.beachPolygons.length).toBe(1);

    for (const tree of ['coconut_palm.glb', 'neem_tree.glb']) {
      const p = path.resolve(process.cwd(), 'public/models/trees', tree);
      expect(fs.existsSync(p)).toBe(true);
      const buf = fs.readFileSync(p);
      expect(buf.subarray(0, 4).toString('ascii')).toBe('glTF');
    }
  });
});
