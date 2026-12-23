import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  chennaiLatLonToMacroWorld,
  createFloatingOriginState,
  isWithinRebasedRadius,
  macroDeltaViaFloatingOrigin,
  rebaseFloatingOrigin,
  renderRelToWorld,
  worldToRenderRel,
} from '../world/worldCoords';
import { sampleChennaiGroundY } from '../world/chennaiSectorElevation';
import {
  CHENNAI_PEDESTRIAN_CORRIDORS,
  TRAFFIC_POLICE_BOOTHS,
  buildTrafficPoliceBoothPlacements,
  samplePedestrianCorridorPoint,
} from '../world/chennaiStreetFurniture';
import { AIRCRAFT_SPAWN_PADS } from '../world/chennaiAircraft';
import {
  CHENNAI_DISTRICT_LANDMARKS,
  CHENNAI_LIVING_SPOTS,
  buildChennaiDistrictLandmarks,
} from '../render/chennaiDistrictLandmarks';
import {
  CHENNAI_GTA_STORY_MISSIONS,
  CHENNAI_MISSION_ANCHORS,
  CHENNAI_MISSION_DEFS,
  CHENNAI_SIDE_ACTIVITIES,
  ChennaiMissionRunner,
  POLICE_ESCALATION_TABLE,
  resolveMissionStageForPeriod,
} from '../missions/chennaiStorySystem';
import { migrateSaveState } from '../save';

const idGeo = <T extends THREE.BufferGeometry>(g: T): T => g;
const idMat = <T extends THREE.Material>(m: T): T => m;

describe('Phase A–C: Floating Origin, Z0–Z7 Landmarks, Ped Corridors & GTA Mission Loop', () => {
  it('preserves radar delta and mission trigger distance within < 0.05 wu across floating-origin rebases (U14)', () => {
    const origin = createFloatingOriginState();
    const target = chennaiLatLonToMacroWorld(13.0825, 80.2750, 1.35); // Central
    const baseDelta = macroDeltaViaFloatingOrigin(origin, 1000, -500, target.x, target.z);
    const baseCheck = isWithinRebasedRadius(origin, target.x + 15, target.z - 12, target.x, target.z, 30);

    // Jump across multiple zones triggering floating-origin rebases
    const jumps: Array<[number, number]> = [
      [14_000, -12_000],
      [-18_000, 16_000],
      [25_000, 22_000],
    ];
    for (const [jx, jz] of jumps) {
      rebaseFloatingOrigin(origin, jx, jz, 10_000);
      const d = macroDeltaViaFloatingOrigin(origin, 1000, -500, target.x, target.z);
      expect(Math.abs(d.dx - baseDelta.dx)).toBeLessThan(0.05);
      expect(Math.abs(d.dz - baseDelta.dz)).toBeLessThan(0.05);

      const rel = worldToRenderRel(origin, target.x, target.z);
      const roundTrip = renderRelToWorld(origin, rel.x, rel.z);
      expect(Math.abs(roundTrip.x - target.x)).toBeLessThan(0.001);
      expect(Math.abs(roundTrip.z - target.z)).toBeLessThan(0.001);

      const check = isWithinRebasedRadius(origin, target.x + 15, target.z - 12, target.x, target.z, 30);
      expect(check.inside).toBe(baseCheck.inside);
      expect(Math.abs(check.distWu - baseCheck.distWu)).toBeLessThan(0.05);
    }
    expect(origin.rebaseCount).toBeGreaterThanOrEqual(2);
  });

  it('places dedicated traffic-police booths (U16) and samples all 5 high-footfall pedestrian corridors', () => {
    expect(TRAFFIC_POLICE_BOOTHS.length).toBeGreaterThanOrEqual(7);
    const booths = buildTrafficPoliceBoothPlacements(1.35, (x, z) => sampleChennaiGroundY(x, z, 1.35));
    const zoneSet = new Set(booths.map((b) => b.zoneId));
    expect(zoneSet.has(0) && zoneSet.has(1) && zoneSet.has(3) && zoneSet.has(4) && zoneSet.has(5)).toBe(true);
    for (const b of booths) {
      expect(Number.isFinite(b.x) && Number.isFinite(b.y) && Number.isFinite(b.z)).toBe(true);
    }

    expect(CHENNAI_PEDESTRIAN_CORRIDORS.length).toBe(5);
    for (const cor of CHENNAI_PEDESTRIAN_CORRIDORS) {
      const mid = samplePedestrianCorridorPoint(cor.id, 0.5, 1.35);
      expect(mid).not.toBeNull();
      expect(Number.isFinite(mid!.x) && Number.isFinite(mid!.z) && Number.isFinite(mid!.yaw)).toBe(true);
    }
  });

  it('builds grounded Z0–Z7 hero landmarks (incl. Z2/Z6/Z7), era gating, safehouses & aircraft pads', () => {
    const built = buildChennaiDistrictLandmarks(1.35, idGeo, idMat);
    expect(built.landmarkCount).toBe(CHENNAI_DISTRICT_LANDMARKS.length);
    expect(built.allEraGroup.children.length).toBeGreaterThanOrEqual(10);
    expect(built.modern2026Group.children.length).toBe(2); // Tidel Park + OMR Toll Plaza gated to 2026!
    expect(built.trafficBoothInst.count).toBe(TRAFFIC_POLICE_BOOTHS.length);
    expect(CHENNAI_LIVING_SPOTS.filter((s) => s.kind === 'safehouse').length).toBeGreaterThanOrEqual(4);
    expect(CHENNAI_LIVING_SPOTS.filter((s) => s.kind === 'garage').length).toBeGreaterThanOrEqual(4);
    expect(AIRCRAFT_SPAWN_PADS.some((p) => p.zoneId === 7)).toBe(true);

    // Every landmark box must have finite bounds with no NaN
    for (const g of [built.allEraGroup, built.modern2026Group]) {
      for (const ch of g.children) {
        const box = new THREE.Box3().setFromObject(ch);
        expect(box.isEmpty()).toBe(false);
        expect(Number.isFinite(box.min.y) && Number.isFinite(box.max.y)).toBe(true);
      }
    }
    const beforeRot = built.anim.rotatingObjects[0].rotation.y;
    built.anim.update(4.0);
    expect(built.anim.rotatingObjects[0].rotation.y).not.toBe(beforeRot);
  });

  it('runs GTA-style mission state machine (briefing -> active -> fail -> retry -> pass) and persists new save fields', () => {
    expect(CHENNAI_GTA_STORY_MISSIONS.length).toBe(10);
    expect(CHENNAI_SIDE_ACTIVITIES.length).toBeGreaterThanOrEqual(5);
    expect(POLICE_ESCALATION_TABLE.length).toBe(5);

    // Every objective coord must project cleanly to finite macro coordinates
    for (const m of CHENNAI_GTA_STORY_MISSIONS) {
      for (const o of m.objectives) {
        const pt = chennaiLatLonToMacroWorld(o.lat, o.lon, 1.35);
        expect(Number.isFinite(pt.x) && Number.isFinite(pt.z)).toBe(true);
      }
    }

    const runner = new ChennaiMissionRunner(1.35);
    const origin = createFloatingOriginState();
    rebaseFloatingOrigin(origin, 20_000, -10_000, 10_000);

    expect(runner.startBriefing('sa_01_first_shift')).toBe(true);
    expect(runner.getSnapshot().state).toBe('briefing');
    expect(runner.activate()).toBe(true);
    expect(runner.getSnapshot().state).toBe('active');

    runner.fail();
    expect(runner.getSnapshot().state).toBe('failed');
    expect(runner.retry()).toBe(true);
    expect(runner.getSnapshot().state).toBe('active');

    const obj0 = CHENNAI_GTA_STORY_MISSIONS[0].objectives[0];
    const p0 = chennaiLatLonToMacroWorld(obj0.lat, obj0.lon, 1.35);
    const r1 = runner.step(origin, p0.x, p0.z, 0.1);
    expect(r1.advanced).toBe(true);
    expect(r1.passed).toBe(false);

    const obj1 = CHENNAI_GTA_STORY_MISSIONS[0].objectives[1];
    const p1 = chennaiLatLonToMacroWorld(obj1.lat, obj1.lon, 1.35);
    const r2 = runner.step(origin, p1.x, p1.z, 0.1);
    expect(r2.passed).toBe(true);
    expect(runner.getSnapshot().state).toBe('passed');

    // Backward-compatible persistence of new save fields
    const saved = migrateSaveState({
      version: 2,
      cash: 1200,
      completedMissionIds: ['m01_gate_open'],
      currentMissionIndex: 1,
      unlockedSafehouses: ['safehouse_marina', 'safehouse_tnagar'],
      bestRaceTimesSec: { side_race_marina: 48.2 },
      completedStoryActs: ['act_1'],
    });
    expect(saved.unlockedSafehouses).toEqual(['safehouse_marina', 'safehouse_tnagar']);
    expect(saved.bestRaceTimesSec?.side_race_marina).toBeCloseTo(48.2, 2);
    expect(saved.completedStoryActs).toEqual(['act_1']);

    // Verify Mission Design Document v1.0 schema (M01–M10, 3 stages each, verified WGS-84 anchors & M09 1987 toggle)
    expect(CHENNAI_MISSION_DEFS.length).toBe(10);
    expect(CHENNAI_MISSION_ANCHORS.vomm_rwy07.headingDeg).toBeCloseTo(68.8, 1);
    expect(CHENNAI_MISSION_ANCHORS.vomm_rwy25.headingDeg).toBeCloseTo(248.8, 1);
    for (const def of CHENNAI_MISSION_DEFS) {
      expect(def.stages.length).toBe(3);
      for (const st of def.stages) {
        const pt = chennaiLatLonToMacroWorld(st.lat, st.lon, 1.35);
        expect(Number.isFinite(pt.x) && Number.isFinite(pt.z)).toBe(true);
      }
    }
    const tidel = CHENNAI_MISSION_DEFS.find((m) => m.id === 'act3_tidel_park')!;
    const s2026 = resolveMissionStageForPeriod(tidel.stages[0], '2026');
    const s1987 = resolveMissionStageForPeriod(tidel.stages[0], '1987');
    expect(s2026.labelEn).toContain('Tidel Park');
    expect(s1987.labelEn).toContain('Taramani Industrial Data Depot');

    // Verify ChennaiMissionRunner executes MissionDef IDs directly with period switching
    const docRunner = new ChennaiMissionRunner(1.35);
    expect(docRunner.startBriefing('act3_tidel_park', '1987')).toBe(true);
    expect(docRunner.getSnapshot().objectiveLabel).toContain('Taramani Industrial Data Depot');
    expect(docRunner.startBriefing('act3_tidel_park', '2026')).toBe(true);
    expect(docRunner.getSnapshot().objectiveLabel).toContain('Tidel Park');
  });
});
