import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildExtrudedOsmBuildings,
  filterBuildingsAvoidingCorridors,
} from '../world/chennaiBuildings';
import { isHeritageNonConformingZone } from '../world/tncdbrRules';
import {
  buildRoadCrossSectionSpec,
  computeRoadCharacter,
  inferRoadWidthProvenance,
  synthesizeAllSectorInfill,
  synthesizeResidentialPlots,
  synthesizeStreetWall,
} from '../world/urbanMorphology';
import { CHENNAI_ZONES } from '../world/chennaiRegions';
import { CHENNAI_LANDMARK_GLB_MAP } from '../render/chennaiCustomModels';
import { STREET_REFERENCES } from '../world/units';
import type { OsmBuildingFootprint } from '../world/chennaiGeoLoader';

describe('Phase 2 — Roads & Buildings Provenance, TNCDBR & Overlap Safety', () => {
  it('classifies road width provenance as tagged, measured_from_open_data, or default', () => {
    expect(
      inferRoadWidthProvenance({ name: 'Anna Salai', roadClass: 'arterial', widthMeters: 30 })
    ).toBe('measured_from_open_data');
    expect(
      inferRoadWidthProvenance({ name: 'Side Street', roadClass: 'local', widthMeters: 7.0 })
    ).toBe('default');
    expect(
      inferRoadWidthProvenance({ name: 'Chakrapani Street', roadClass: 'collector', widthMeters: 25.0 })
    ).toBe('tagged');
    expect(
      inferRoadWidthProvenance({
        name: 'Any Road',
        roadClass: 'local',
        widthMeters: 7.0,
        widthSource: 'tagged',
      })
    ).toBe('tagged');
  });

  it('builds class-based road cross-sections anchored to units.ts STREET_REFERENCES', () => {
    const arterialChar = computeRoadCharacter({
      name: 'Anna Salai',
      osmClass: 'arterial',
      widthMeters: 30,
      isOneway: false,
      zoneId: 0,
    });
    const arterialSpec = buildRoadCrossSectionSpec(arterialChar, 'measured_from_open_data');
    expect(arterialSpec.medianWidthM).toBeGreaterThan(0);
    expect(arterialSpec.kerbHeightM).toBeCloseTo(STREET_REFERENCES.kerbHeightM.value, 3);
    expect(arterialSpec.footpathWidthM).toBeGreaterThanOrEqual(STREET_REFERENCES.minFootpathWidthM.value);
    expect(arterialSpec.laneWidthM).toBeGreaterThanOrEqual(STREET_REFERENCES.trafficLaneMinM.value);
    expect(arterialSpec.laneWidthM).toBeLessThanOrEqual(STREET_REFERENCES.trafficLaneMaxM.value);

    const laneChar = computeRoadCharacter({
      name: 'Unnamed Lane',
      osmClass: 'local',
      widthMeters: 6,
      isOneway: false,
      zoneId: 1,
    });
    const laneSpec = buildRoadCrossSectionSpec(laneChar, 'default');
    expect(laneSpec.medianWidthM).toBe(0);
    expect(laneSpec.footpathWidthM).toBe(0);
    expect(laneSpec.hasStormDrain).toBe(false);
  });

  it('preserves older non-conforming George Town (Z1) buildings while clamping other zones', () => {
    expect(isHeritageNonConformingZone(1)).toBe(true);
    expect(isHeritageNonConformingZone(0)).toBe(false);

    const makeFp = (zoneId: number): OsmBuildingFootprint => ({
      points: new Float32Array([0, 0, 12, 0, 12, 12, 0, 12]),
      pointCount: 4,
      levels: 5,
      heightMeters: 16.5,
      isCore: true,
      centroidX: 6,
      centroidZ: 6,
      zoneId,
    });
    const narrowLaneLookup = () => ({
      widthMeters: 7,
      yawRad: 0,
      roadClass: 'local' as const,
      name: 'Narrow Bazaar Lane',
    });

    const [z1Bld] = buildExtrudedOsmBuildings([makeFp(1)], 1.35, narrowLaneLookup, '1987');
    const [z0Bld] = buildExtrudedOsmBuildings([makeFp(0)], 1.35, narrowLaneLookup, '1987');

    expect(z1Bld.source).toBe('osm');
    expect(z1Bld.heritageNonConforming).toBe(true);
    expect(z1Bld.tncdbrCapApplied).toBe(false);
    expect(z1Bld.heightWu1987).toBeCloseTo(16.5 * 1.35, 2);

    expect(z0Bld.source).toBe('osm');
    expect(z0Bld.heritageNonConforming).toBe(false);
    expect(z0Bld.tncdbrCapApplied).toBe(true);
    expect(z0Bld.heightWu1987).toBeCloseTo(12.0 * 1.35, 2);
  });

  it('tags all synthesized street walls, residential plots, and sector infill as generated', () => {
    const road = {
      points: new Float32Array([0, 0, 120, 0]),
      pointCount: 2,
      name: 'Test Street',
      widthMeters: 12,
      roadClass: 'collector' as const,
      oneway: false,
      zoneId: 0,
    };
    const z0Char = computeRoadCharacter({ name: road.name, osmClass: 'collector', widthMeters: 12, isOneway: false, zoneId: 0 });
    const walls = synthesizeStreetWall(road, z0Char, CHENNAI_ZONES[0]);
    expect(walls.length).toBeGreaterThan(0);
    expect(walls.every((w) => w.source === 'generated')).toBe(true);

    const z4Char = computeRoadCharacter({ name: road.name, osmClass: 'collector', widthMeters: 12, isOneway: false, zoneId: 4 });
    const plots = synthesizeResidentialPlots(road, z4Char, CHENNAI_ZONES[4]);
    expect(plots.length).toBeGreaterThan(0);
    expect(plots.every((p) => p.source === 'generated')).toBe(true);

    const infill = synthesizeAllSectorInfill([road], { zoneQuotas: { 0: 10, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 } });
    expect(infill.length).toBeGreaterThan(0);
    expect(infill.every((b) => b.source === 'generated')).toBe(true);
  });

  it('filters out building centroids overlapping road carriageways or rail tracks', () => {
    const sample = [
      { id: 'on_road', cx: 10, cz: 0 },
      { id: 'on_rail', cx: 50, cz: 0 },
      { id: 'clear', cx: 90, cz: 30 },
    ];
    const filtered = filterBuildingsAvoidingCorridors(
      sample,
      (x) => (Math.abs(x - 10) < 2 ? { distWu: 2, halfWidthWu: 6 } : { distWu: 40, halfWidthWu: 6 }),
      (x) => Math.abs(x - 50) < 2
    );
    expect(filtered.kept.map((b) => b.id)).toEqual(['clear']);
    expect(filtered.removedRoadOverlap).toBe(1);
    expect(filtered.removedRailOverlap).toBe(1);
  });

  it('removes env_dao_m3tv from Marina Beach sand and stores a valid Phase 2 audit report', () => {
    expect(CHENNAI_LANDMARK_GLB_MAP.marina_beach_real).toBeUndefined();

    const auditPath = path.join(process.cwd(), 'reports', 'phase2_road_building_audit.json');
    expect(fs.existsSync(auditPath)).toBe(true);
    const audit = JSON.parse(fs.readFileSync(auditPath, 'utf-8'));
    expect(audit.roadsBin.totalSegments).toBe(23261);
    expect(audit.buildingsBin.totalBuildings).toBe(36024);
    expect(audit.osmRoads.provenanceCounts.default).toBeGreaterThan(audit.osmRoads.provenanceCounts.tagged_width);
    expect(audit.zoneCoverageGapReport).toHaveLength(8);
  });
});
