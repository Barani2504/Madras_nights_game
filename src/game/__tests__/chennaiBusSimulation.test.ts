import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CHENNAI_BUS_ASSET_ORDER,
  CHENNAI_BUS_SPECS,
  buildChennaiBusRoutes,
  computeBusLaneOffsetWu,
  sampleBusPoseAtTime,
} from '../world/chennaiBusSimulation';
import { decodeRoadsLayer, parseMng1Binary } from '../world/chennaiGeoLoader';
import { getRoadHalfWidthWu } from '../world/urbanMorphology';
import { chennaiLatLonToMacroWorld } from '../world/worldCoords';

const GEO_DIR = path.resolve(process.cwd(), 'public/geo');

function loadRealRoads() {
  const raw = fs.readFileSync(path.join(GEO_DIR, 'roads.bin'));
  return decodeRoadsLayer(parseMng1Binary(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)));
}

describe('Live Chennai Bus Routes, LHT Alignment & Stop-and-Go Motion', () => {
  it('assigns all 3 GLB bus models across real Chennai corridors inside road lane bounds', () => {
    const wu = 1.35;
    const marina = chennaiLatLonToMacroWorld(13.04995, 80.2824, wu);
    const roads = loadRealRoads();
    const routes = buildChennaiBusRoutes(roads, {
      wuPerMeter: wu,
      maxBuses: 30,
      focusX: marina.x,
      focusZ: marina.z,
    });

    expect(routes.length).toBeGreaterThanOrEqual(20);
    const seenAssets = new Set(routes.map((r) => r.assetId));
    for (const id of CHENNAI_BUS_ASSET_ORDER) {
      expect(seenAssets.has(id)).toBe(true);
    }

    for (const r of routes) {
      const spec = CHENNAI_BUS_SPECS[r.assetId];
      const halfBusWu = spec.widthM * 0.5 * wu;
      expect(r.totalLenWu).toBeGreaterThanOrEqual(180 * wu);
      // Full bus body fits cleanly within the carriageway half-width
      expect(r.laneOffsetMagWu + halfBusWu).toBeLessThanOrEqual(r.roadHalfWidthWu + 0.05);
      // One-way roads strictly enforce forward dir = 1 at all timestamps
      if (r.oneway) {
        for (const t of [0, 12, 35, 90, 240]) {
          expect(sampleBusPoseAtTime(r, t).dir).toBe(1);
        }
      }
    }
  });

  it('produces smooth forward progression and periodic boarding dwells at bus stops', () => {
    const wu = 1.35;
    const road = {
      name: 'Anna Salai',
      roadClass: 'arterial' as const,
      widthMeters: 30,
      oneway: false,
      pointCount: 3,
      points: new Float32Array([0, 0, 0, 400 * wu, 200 * wu, 800 * wu]),
      zoneId: 0,
    };
    const [agent] = buildChennaiBusRoutes([road], { wuPerMeter: wu, maxBuses: 1 });
    expect(agent).toBeDefined();
    expect(agent.laneOffsetMagWu).toBeGreaterThan(0);
    expect(agent.laneOffsetMagWu).toBeLessThan(getRoadHalfWidthWu(road, wu));

    // Check lane clearance helper on narrow vs wide roads
    const narrowLane = computeBusLaneOffsetWu({ roadClass: 'collector', widthMeters: 12, oneway: false }, 2.6, wu);
    const wideLane = computeBusLaneOffsetWu({ roadClass: 'arterial', widthMeters: 32, oneway: false }, 2.6, wu);
    expect(wideLane).toBeGreaterThan(narrowLane);

    // Sample across a full stop-and-go cycle to confirm both movement and boarding dwell
    let minSpeed = Infinity;
    let maxSpeed = 0;
    const pStart = sampleBusPoseAtTime(agent, 0);
    const pLater = sampleBusPoseAtTime(agent, 8);
    expect(Math.hypot(pLater.x - pStart.x, pLater.z - pStart.z)).toBeGreaterThan(10);
    for (let t = 0; t < 45; t += 0.5) {
      const s = sampleBusPoseAtTime(agent, t);
      expect(Number.isFinite(s.x) && Number.isFinite(s.y) && Number.isFinite(s.z) && Number.isFinite(s.yaw)).toBe(true);
      minSpeed = Math.min(minSpeed, s.speedFactor);
      maxSpeed = Math.max(maxSpeed, s.speedFactor);
    }
    expect(minSpeed).toBe(0);
    expect(maxSpeed).toBe(1);
  });
});
