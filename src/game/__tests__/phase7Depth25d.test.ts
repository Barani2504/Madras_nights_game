import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DEPTH_CONFIG,
  FLAT_DEPTH_CONFIG,
  computeBuildingGeometry,
  convexHull,
  entitySlices,
  forEachWindow,
  hash01,
  perspectiveScale,
  projectPoint,
  sunFromClock,
  vehicleBodyHeight,
  wallPoint,
  WINDOW_GROUP_COOL,
  WINDOW_GROUP_DARK,
  WINDOW_GROUP_WARM,
} from '../render/depth25d';
import { BUILDINGS, VEHICLE_SPECS } from '../worldData';

const sun = sunFromClock(12);
const B = { id: 'test_b', x: 1000, y: 1000, w: 300, h: 200, heightOffset: 20 };

describe('Phase 7 — 2.5D depth projection', () => {
  it('perspective scale is 1 at ground level and grows with height', () => {
    expect(perspectiveScale(0)).toBeCloseTo(1, 6);
    expect(perspectiveScale(100)).toBeGreaterThan(1);
    expect(perspectiveScale(200)).toBeGreaterThan(perspectiveScale(100));
  });

  it('a point directly under the camera does not move when lifted', () => {
    const p = projectPoint(500, 400, 150, 500, 400);
    expect(p.x).toBeCloseTo(500, 6);
    expect(p.y).toBeCloseTo(400, 6);
  });

  it('lifted points move away from the camera centre', () => {
    const p = projectPoint(700, 400, 120, 500, 400);
    expect(p.x).toBeGreaterThan(700);
    const q = projectPoint(300, 400, 120, 500, 400);
    expect(q.x).toBeLessThan(300);
  });

  it('flat config is effectively orthographic', () => {
    const g = computeBuildingGeometry(B, 400, 400, sun, FLAT_DEPTH_CONFIG);
    expect(g.scale).toBeCloseTo(1, 4);
    expect(g.roof.x).toBeCloseTo(B.x, 1);
    expect(g.roof.w).toBeCloseTo(B.w, 1);
  });

  it('only wall faces looking toward the camera are generated', () => {
    // Camera south of and horizontally centred on the building → only the south wall
    const south = computeBuildingGeometry(B, 1150, 1700, sun);
    expect(south.walls.map((w) => w.side)).toEqual(['s']);
    // Camera north-west → north & west faces are visible, south + east hidden
    const nw = computeBuildingGeometry(B, 600, 600, sun);
    expect(nw.walls.map((w) => w.side).sort()).toEqual(['n', 'w']);
    // Camera far east of the building and level with it → only the east wall
    const east = computeBuildingGeometry(B, 2400, 1100, sun);
    expect(east.walls.map((w) => w.side)).toEqual(['e']);
  });

  it('roof is larger than the footprint and wall quads connect ground to roof', () => {
    const g = computeBuildingGeometry(B, 1150, 1700, sun);
    expect(g.roof.w).toBeGreaterThan(B.w);
    const wall = g.walls[0];
    const bottom = wallPoint(wall, 0.5, 0);
    const top = wallPoint(wall, 0.5, 1);
    expect(bottom.y).toBeCloseTo(B.y + B.h, 3);
    // roof edge of a south wall seen from the south is displaced toward the camera-far side (north)
    expect(top.y).toBeLessThan(bottom.y);
  });

  it('shadow hull covers the footprint and extends along the sun vector', () => {
    const g = computeBuildingGeometry(B, 1150, 1700, sun);
    const xs = g.shadow.filter((_, i) => i % 2 === 0);
    const ys = g.shadow.filter((_, i) => i % 2 === 1);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    expect(minX).toBeLessThanOrEqual(B.x + 1e-6);
    expect(maxX).toBeGreaterThanOrEqual(B.x + B.w - 1e-6);
    expect(minY).toBeLessThanOrEqual(B.y + 1e-6);
    expect(maxY).toBeGreaterThanOrEqual(B.y + B.h - 1e-6);
    const widened = (maxX - minX) + (maxY - minY);
    expect(widened).toBeGreaterThan(B.w + B.h);
  });

  it('convexHull of a square with an interior point drops the interior point', () => {
    const hull = convexHull([0, 0, 10, 0, 10, 10, 0, 10, 5, 5]);
    expect(hull.length / 2).toBe(4);
  });

  it('sun model: morning shadows point west, evening east, noon short, night dim', () => {
    const am = sunFromClock(7.5);
    const pm = sunFromClock(16.5);
    const noon = sunFromClock(12);
    const night = sunFromClock(23);
    expect(am.dx).toBeLessThan(0);
    expect(pm.dx).toBeGreaterThan(0);
    expect(noon.lenPerHeight).toBeLessThan(am.lenPerHeight);
    expect(night.daylight).toBeLessThan(0.05);
    expect(noon.alpha).toBeGreaterThan(night.alpha);
    expect(Math.hypot(am.dx, am.dy)).toBeCloseTo(1, 5);
    expect(sunFromClock(12, 'heavy_monsoon').alpha).toBeLessThan(noon.alpha);
  });

  it('window generation is deterministic and lit share rises at night', () => {
    const g = computeBuildingGeometry(B, 1150, 1700, sun);
    const wall = g.walls[0];
    const count = (night: number, grp: number): number => {
      let n = 0;
      forEachWindow(B, wall, g.height, night, grp, () => n++);
      return n;
    };
    expect(count(0.9, WINDOW_GROUP_WARM)).toBe(count(0.9, WINDOW_GROUP_WARM));
    const litNight = count(1, WINDOW_GROUP_WARM) + count(1, WINDOW_GROUP_COOL);
    const litDay = count(0, WINDOW_GROUP_WARM) + count(0, WINDOW_GROUP_COOL);
    expect(litNight).toBeGreaterThan(litDay);
    // every window belongs to exactly one group
    const all = count(0.5, WINDOW_GROUP_DARK) + count(0.5, WINDOW_GROUP_WARM) + count(0.5, WINDOW_GROUP_COOL);
    expect(all).toBeGreaterThan(0);
  });

  it('hash01 stays in [0,1) and is stable', () => {
    for (let i = 0; i < 200; i++) {
      const v = hash01(1234, i, i * 3);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
    expect(hash01(9, 4, 5)).toBe(hash01(9, 4, 5));
  });

  it('entity slices rise monotonically and lifted bodies move up the screen', () => {
    const slices = entitySlices(900, 900, 24, 5, 600, 1000, 0, DEFAULT_DEPTH_CONFIG);
    expect(slices).toHaveLength(5);
    expect(slices[0].tone).toBe(0);
    expect(slices[4].tone).toBe(1);
    for (let i = 1; i < slices.length; i++) {
      expect(Math.abs(slices[i].dx)).toBeGreaterThanOrEqual(Math.abs(slices[i - 1].dx));
    }
    const air = entitySlices(600, 1000, 24, 2, 600, 1000, 40);
    expect(air[1].dy).toBeLessThan(0);
  });

  it('every real map building yields valid geometry from several camera positions', () => {
    for (const b of BUILDINGS) {
      for (const cam of [[0, 0], [2800, 2000], [5600, 4160], [b.x + b.w / 2, b.y + b.h + 500]]) {
        const g = computeBuildingGeometry(b, cam[0], cam[1] + DEFAULT_DEPTH_CONFIG.tiltY, sun);
        expect(Number.isFinite(g.roof.x) && Number.isFinite(g.roof.w) && g.roof.w > 0).toBe(true);
        expect(g.walls.length).toBeLessThanOrEqual(2);
        for (const w of g.walls) expect(w.pts.every(Number.isFinite)).toBe(true);
      }
    }
  });

  it('every vehicle kind has a sensible body height', () => {
    for (const kind of Object.keys(VEHICLE_SPECS)) {
      const h = vehicleBodyHeight(kind);
      expect(h).toBeGreaterThan(8);
      expect(h).toBeLessThan(60);
    }
  });
});
