import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  decodeMetroLayer,
  decodeRailLayer,
  parseMng1Binary,
} from '../world/chennaiGeoLoader';
import {
  RAIL_SYSTEM_SPECS,
  RailBoardingController,
  RailTrainSimulationUnit,
  buildRailTrackGraph,
  collectTrackInputs,
  isRailServiceOperational,
  resolvePlatformSide,
} from '../world/chennaiRailGraph';
import { computeOsmLevelCrossings } from '../world/chennaiRailAndWater';

function loadBin(name: string): ArrayBuffer {
  const buf = fs.readFileSync(path.join(process.cwd(), 'public', 'geo', name));
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

describe('Phase 4 — Broad/Standard Gauge Specs, Track Graph, Bogie Kinematics & Boarding', () => {
  it('enforces exact verified gauges and coach/platform dimensions for Suburban, MRTS, and CMRL Metro', () => {
    expect(RAIL_SYSTEM_SPECS.suburban.gaugeMeters).toBeCloseTo(1.676, 3);
    expect(RAIL_SYSTEM_SPECS.mrts.gaugeMeters).toBeCloseTo(1.676, 3);
    expect(RAIL_SYSTEM_SPECS.metro.gaugeMeters).toBeCloseTo(1.435, 3);

    expect(RAIL_SYSTEM_SPECS.suburban.coachLengthBodyM).toBeCloseTo(21.336, 3);
    expect(RAIL_SYSTEM_SPECS.suburban.coachWidthM).toBeCloseTo(3.245, 3);
    expect(RAIL_SYSTEM_SPECS.suburban.platformHeightM).toBeCloseTo(0.84, 3);

    expect(RAIL_SYSTEM_SPECS.metro.coachLengthBodyM).toBeCloseTo(22.6, 2);
    expect(RAIL_SYSTEM_SPECS.metro.coachWidthM).toBeCloseTo(2.9, 2);
    expect(RAIL_SYSTEM_SPECS.metro.coachHeightM).toBeCloseTo(3.9, 2);
    expect(RAIL_SYSTEM_SPECS.metro.platformLengthM).toBe(135);
    expect(RAIL_SYSTEM_SPECS.metro.platformHeightM).toBeGreaterThan(RAIL_SYSTEM_SPECS.suburban.platformHeightM);
  });

  it('builds a real track graph from rail.bin and metro.bin with audited components, kinks, and zero impossible grades', () => {
    const rail = decodeRailLayer(parseMng1Binary(loadBin('rail.bin')));
    const metro = decodeMetroLayer(parseMng1Binary(loadBin('metro.bin')));

    const inputs1987 = collectTrackInputs(rail.tracks, metro.lines, '1987');
    const graph1987 = buildRailTrackGraph(inputs1987, 1.35, 8.0);
    expect(graph1987.nodeCount).toBeGreaterThan(500);
    expect(graph1987.edgeCount).toBeGreaterThan(500);
    expect(graph1987.totalLengthKm).toBeGreaterThan(100);
    expect(graph1987.impossibleGradientCount).toBe(0);

    const inputs2026 = collectTrackInputs(rail.tracks, metro.lines, '2026');
    const graph2026 = buildRailTrackGraph(inputs2026, 1.35, 8.0);
    expect(graph2026.totalLengthKm).toBeGreaterThan(graph1987.totalLengthKm);
    expect(graph2026.impossibleGradientCount).toBe(0);

    // Ensure Phase 2 under-construction corridors exist in metro.bin and stay gated off by default
    const phase2Lines = metro.lines.filter((l) => l.status === 'under_construction');
    expect(phase2Lines.length).toBe(3);

    // Verify elevated MRTS tracks do NOT emit surface road level crossings
    const dummyRoad = {
      points: new Float32Array([-50, 0, 50, 0]),
      pointCount: 2,
      roadClass: 'arterial' as const,
      widthMeters: 20,
      oneway: false,
      name: 'Test Arterial',
    };
    const mrtsTrack = {
      points: new Float32Array([0, -50, 0, 50]),
      pointCount: 2,
      route: 'mrts' as const,
    };
    const bgTrack = {
      points: new Float32Array([0, -50, 0, 50]),
      pointCount: 2,
      route: 'beach_tambaram' as const,
    };
    expect(computeOsmLevelCrossings([mrtsTrack], [dummyRoad])).toHaveLength(0);
    expect(computeOsmLevelCrossings([bgTrack], [dummyRoad])).toHaveLength(1);
  });

  it('blocks MRTS/Metro in 1987 and blocks Phase 2 under-construction trains unless an official source override exists', () => {
    expect(isRailServiceOperational({ system: 'suburban', period: '1987' })).toBe(true);
    expect(isRailServiceOperational({ system: 'mrts', period: '1987' })).toBe(false);
    expect(isRailServiceOperational({ system: 'metro', period: '1987', metroStatus: 'operational' })).toBe(false);

    expect(isRailServiceOperational({ system: 'mrts', period: '2026' })).toBe(true);
    expect(isRailServiceOperational({ system: 'metro', period: '2026', metroLineId: 'blue', metroStatus: 'operational' })).toBe(true);
    expect(isRailServiceOperational({ system: 'metro', period: '2026', metroLineId: 'phase2_c4', metroStatus: 'under_construction' })).toBe(false);
    expect(
      isRailServiceOperational({
        system: 'metro',
        period: '2026',
        metroLineId: 'phase2_c4',
        metroStatus: 'under_construction',
        openedOverrides: [
          {
            lineId: 'phase2_c4',
            officialSourceUrl: 'https://chennaimetrorail.org/press-release-example',
            openedDate: '2026-06-01',
          },
        ],
      })
    ).toBe(true);
  });

  it('simulates curved bogie alignment, braking/platform stop, headway spacing, platform-side doors, and player boarding', () => {
    const wu = 1.35;
    // Curved path (east then south-east) ~ 400 m
    const pts = new Float32Array([0, 0, 200 * wu, 0, 380 * wu, 120 * wu]);
    const stopSide = resolvePlatformSide(1, 0, 0, 8); // +Z south = right of eastbound train
    expect(stopSide).toBe('right');
    expect(resolvePlatformSide(1, 0, 0, -8)).toBe('left');

    const train = new RailTrainSimulationUnit({
      system: 'metro',
      pathPts: pts,
      pathCount: 3,
      wuPerMeter: wu,
      stops: [{ name: 'Egmore', distanceAlongM: 120, platformSide: stopSide }],
    });

    // Headway spacing blocks train when another train is 50 m ahead
    train.speedMps = 10;
    train.step(0.2, 50 + train.distanceM, 120);
    expect(train.headwayBlocked).toBe(true);
    expect(train.state).toBe('braking');

    // Run unblocked until stopping cleanly at Egmore platform
    let arrived = false;
    for (let i = 0; i < 400; i++) {
      train.step(0.1);
      if (train.state === 'dwelling') {
        arrived = true;
        break;
      }
    }
    expect(arrived).toBe(true);
    expect(train.doorsOpen).toBe(true);
    expect(train.openDoorSide).toBe('right');
    expect(Math.abs(train.distanceM - 120)).toBeLessThanOrEqual(1.2);

    // Bogies remain separated by ~2 × bogieHalfWheelbaseM
    const pose = train.getBogiePose();
    const spanM = Math.hypot(pose.frontX - pose.rearX, pose.frontZ - pose.rearZ) / wu;
    expect(spanM).toBeCloseTo(RAIL_SYSTEM_SPECS.metro.bogieHalfWheelbaseM * 2, 0);

    // Player enters station -> platform -> boards dwelling train -> alights -> exits
    const board = new RailBoardingController();
    expect(board.boardTrain(train, 'green')).toBe(false);
    expect(board.enterStation('Egmore')).toBe(true);
    expect(board.reachPlatform()).toBe(true);
    expect(board.boardTrain(train, 'green')).toBe(true);
    expect(board.state).toBe('riding_train');
    expect(board.alightTrain(train)).toBe(true);
    expect(board.exitStation()).toBe(true);
    expect(board.state).toBe('on_foot');
  });
});
