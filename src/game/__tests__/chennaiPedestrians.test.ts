import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PEDESTRIAN_LOD_TIERS,
  PEDESTRIAN_STREAM_RADIUS_METERS,
  classifyPedestrianLodTier,
  generateMacroPedestrianCrowd,
  sampleWardPopulationWeight,
} from '../systems/chennaiPedestrianFlow';
import type { WardPopulationData } from '../world/chennaiGeoLoader';
import { chennaiLatLonToMacroWorld, CHENNAI_ORIGIN_METERS, REAL_CHENNAI_POIS } from '../world/worldCoords';

const POP_PATH = path.resolve(process.cwd(), 'public/geo/ward_population.json');

describe('Chennai Pedestrian Streaming, 3-LOD Tiers & Ward Density', () => {
  it('uses an 800 m macro streaming radius and 3 LOD tiers', () => {
    expect(PEDESTRIAN_STREAM_RADIUS_METERS).toBe(800);
    expect(classifyPedestrianLodTier(80)).toBe('articulated');
    expect(classifyPedestrianLodTier(320)).toBe('capsule');
    expect(classifyPedestrianLodTier(700)).toBe('billboard');
    expect(classifyPedestrianLodTier(950)).toBe('culled');
    expect(PEDESTRIAN_LOD_TIERS.articulatedCap).toBe(40);
    expect(PEDESTRIAN_LOD_TIERS.capsuleCap).toBe(200);
    expect(PEDESTRIAN_LOD_TIERS.billboardCap).toBe(600);
  });

  it('spawns >= 100 pedestrians at Marina Beach, >= 30 at OMR, and social pairs/triples', () => {
    const pop = JSON.parse(fs.readFileSync(POP_PATH, 'utf8')) as WardPopulationData;
    const marina = chennaiLatLonToMacroWorld(REAL_CHENNAI_POIS.marinaBeach.lat, REAL_CHENNAI_POIS.marinaBeach.lon);
    const omr = chennaiLatLonToMacroWorld(REAL_CHENNAI_POIS.omrCorridor.lat, REAL_CHENNAI_POIS.omrCorridor.lon);
    const gt = chennaiLatLonToMacroWorld(REAL_CHENNAI_POIS.georgeTown.lat, REAL_CHENNAI_POIS.georgeTown.lon);

    const wMarina = sampleWardPopulationWeight(marina.x, marina.z, pop, 1.35, CHENNAI_ORIGIN_METERS);
    const wOmr = sampleWardPopulationWeight(omr.x, omr.z, pop, 1.35, CHENNAI_ORIGIN_METERS);
    const wGt = sampleWardPopulationWeight(gt.x, gt.z, pop, 1.35, CHENNAI_ORIGIN_METERS);
    expect(wGt).toBeGreaterThanOrEqual(wOmr * 1.5);

    const marinaCrowd = generateMacroPedestrianCrowd({
      focusX: marina.x,
      focusZ: marina.z,
      densityWeight: wMarina,
      seed: 1987,
    });
    expect(marinaCrowd.length).toBeGreaterThanOrEqual(100);
    expect(marinaCrowd.some((p) => p.groupId !== null)).toBe(true);

    const omrCrowd = generateMacroPedestrianCrowd({
      focusX: omr.x,
      focusZ: omr.z,
      densityWeight: wOmr,
      seed: 1987,
    });
    expect(omrCrowd.length).toBeGreaterThanOrEqual(30);
  });
});
