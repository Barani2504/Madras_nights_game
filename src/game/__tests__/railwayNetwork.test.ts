import { describe, expect, it } from 'vitest';
import type { PlayerState, VehicleEntity } from '../simTypes';
import {
  createInitialTrainState,
  createWestSuburbanTrainState,
  evaluateCrossingStates,
  fastSkipTrainToNextStation,
  findNearestBoardableTrainCar,
  isBlockedByLevelCrossing,
  resolveTrainCollisions,
  stepTrainSimulation,
  type CrossingGateState,
} from '../systems/trainSimulation';
import {
  ALL_RAIL_LOOP_IDS,
  RAIL_LEVEL_CROSSINGS,
  RAIL_LOOPS,
  RAIL_RIVER_VIADUCT_XS,
  RAIL_STATIONS,
  getNetworkRailElevation,
  sampleRailLoopAtDistance,
} from '../world/madrasRailNetwork';

function makeMockPlayer(x = 500, y = 500): PlayerState {
  return {
    x,
    y,
    prevX: x,
    prevY: y,
    vx: 0,
    vy: 0,
    angle: 0,
    prevAngle: 0,
    hp: 100,
    maxHp: 100,
    armour: 50,
    maxArmour: 100,
    weapon: 'pistol',
    attackCooldown: 0,
    meleeSwingTimer: 0,
    hitFlash: 0,
    vehicleId: null,
    walkCycle: 0,
    trainMode: 'none',
    boardedTrainId: null,
  };
}

function makeMockVehicle(x: number, y: number): VehicleEntity {
  return {
    id: 701,
    kind: 'sports_coupe',
    x,
    y,
    prevX: x,
    prevY: y,
    vx: 0,
    vy: 0,
    angle: 0,
    prevAngle: 0,
    hp: 120,
    maxHp: 120,
    isTraffic: true,
    isPolice: false,
    driverIsPlayer: false,
    airTimer: 0,
    hitFlash: 0,
    sirenPhase: 0,
    aiLaneDir: 1,
    aiTurnCooldown: 0,
  };
}

describe('Madras Suburban Railway Network (Twin Loops, Viaducts, Crossings & Gameplay)', () => {
  it('maintains C1 closed-loop continuity across s=0 and s=totalLength on both loops', () => {
    for (const loopId of ALL_RAIL_LOOP_IDS) {
      const total = RAIL_LOOPS[loopId].totalLength;
      const pStart = sampleRailLoopAtDistance(loopId, 0);
      const pWrap = sampleRailLoopAtDistance(loopId, total);
      const pNeg = sampleRailLoopAtDistance(loopId, -0.5);
      const pNearEnd = sampleRailLoopAtDistance(loopId, total - 0.5);

      expect(Math.hypot(pStart.x - pWrap.x, pStart.z - pWrap.z)).toBeLessThan(0.01);
      expect(Math.hypot(pStart.tx - pWrap.tx, pStart.tz - pWrap.tz)).toBeLessThan(0.001);
      expect(Math.hypot(pNeg.x - pNearEnd.x, pNeg.z - pNearEnd.z)).toBeLessThan(0.01);
    }
  });

  it('defines 9 stations (including Elevated Marina MRTS) and 4 Cooum River viaducts with elevated deck clearance', () => {
    expect(RAIL_STATIONS.length).toBe(9);
    for (const st of RAIL_STATIONS) {
      expect(st.shortCode.length).toBeGreaterThanOrEqual(2);
      expect(st.platformW).toBeGreaterThan(0);
      expect(st.platformL).toBeGreaterThan(80);
    }
    expect(RAIL_RIVER_VIADUCT_XS.length).toBe(4);
    for (const viaduct of RAIL_RIVER_VIADUCT_XS) {
      const midZ = (viaduct.zMin + viaduct.zMax) * 0.5;
      expect(getNetworkRailElevation(viaduct.x, midZ)).toBeGreaterThan(45);
    }
    // Elevated Marina MRTS Viaduct clears Core City streets high overhead
    expect(getNetworkRailElevation(15820, 15120)).toBeGreaterThan(95);
    expect(getNetworkRailElevation(14600, 16540)).toBeGreaterThan(95);
  });

  it('excludes Anna Salai Flyover overpass from surface gates and blocks AI traffic cleanly when gates lower', () => {
    expect(RAIL_LEVEL_CROSSINGS.length).toBeGreaterThanOrEqual(10);
    // East Express & West Suburban cross Anna Salai via Egmore Flyover corridor around x=9066..9140, so no gate at (9140, 9446)
    const annaFlyoverGate = RAIL_LEVEL_CROSSINGS.find(
      (c) => Math.abs(c.x - 9140) < 100 && Math.abs(c.z - 9446) < 100
    );
    expect(annaFlyoverGate).toBeUndefined();

    const eastTrain = createInitialTrainState();
    const westTrain = createWestSuburbanTrainState();
    const trains = [eastTrain, westTrain];

    // Pick first horizontal-road level crossing on east_express
    const targetCrossing = RAIL_LEVEL_CROSSINGS.find(
      (c) => c.roadOrientation === 'h' && c.loopIds.includes('east_express')
    );
    expect(targetCrossing).toBeDefined();
    if (!targetCrossing) return;

    const stopS = targetCrossing.stopSs.find((st) => st.loopId === 'east_express')?.s ?? 0;
    eastTrain.s = stopS - 300;
    stepTrainSimulation(0.016, eastTrain, 0.5);

    const gates: CrossingGateState[] = [];
    evaluateCrossingStates(1.0, trains, gates);
    const idx = RAIL_LEVEL_CROSSINGS.indexOf(targetCrossing);
    expect(gates[idx]?.active).toBe(true);
    expect(gates[idx]?.closure).toBeGreaterThan(0.8);

    // Eastbound traffic approaching before gate should halt
    const approachingX = targetCrossing.x - (targetCrossing.gateSideOffset + 45);
    expect(isBlockedByLevelCrossing(approachingX, targetCrossing.z, 1, 0, trains)).toBe(true);

    // Vehicle already past the crossing on the other side must NOT get blocked
    const clearedX = targetCrossing.x + targetCrossing.gateSideOffset + 60;
    expect(isBlockedByLevelCrossing(clearedX, targetCrossing.z, 1, 0, trains)).toBe(false);
  });

  it('supports passenger [E] boarding, [Space] station fast-skip, [F] cab driving, and curve derailment', () => {
    const eastTrain = createInitialTrainState();
    const westTrain = createWestSuburbanTrainState();
    stepTrainSimulation(0.016, eastTrain, 0.5);
    stepTrainSimulation(0.016, westTrain, 0.5);

    const coachPose = eastTrain.cars[2];
    const match = findNearestBoardableTrainCar(coachPose.x + 20, coachPose.z, [
      eastTrain,
      westTrain,
    ]);
    expect(match).not.toBeNull();
    expect(match?.train.id).toBe(eastTrain.id);
    expect(match?.carIndex).toBe(2);
    expect(match?.isLocomotive).toBe(false);

    // Board as passenger & fast-skip to next station
    const player = makeMockPlayer(coachPose.x, coachPose.z);
    eastTrain.playerMode = 'passenger';
    eastTrain.boardedCarIndex = 2;
    player.trainMode = 'passenger';
    player.boardedTrainId = eastTrain.id;

    const startNextName = eastTrain.nextStationName;
    const arrived = fastSkipTrainToNextStation(eastTrain, player);
    expect(arrived).toBe(startNextName);
    expect(eastTrain.stationStoppedAt).toBe(true);
    expect(eastTrain.speedS).toBe(0);
    expect(Math.hypot(player.x - eastTrain.cars[2].x, player.y - eastTrain.cars[2].z)).toBeLessThan(2);

    // Switch to Cab Driver mode: accelerate with throttle, then hit curved track above derail threshold
    eastTrain.playerMode = 'driver';
    eastTrain.boardedCarIndex = 0;
    player.trainMode = 'driver';
    eastTrain.dwellTimer = 0;
    eastTrain.stationStoppedAt = false;

    // Place locomotive just entering first curve on east_express at overspeed
    const loop = RAIL_LOOPS.east_express;
    const firstArc = loop.segments.find((seg) => seg.kind === 'arc');
    const cornerEnterS = firstArc ? firstArc.sStart + 25 : 10880;
    eastTrain.s = cornerEnterS;
    eastTrain.speedS = 540;
    let derailed = false;
    for (let i = 0; i < 45; i++) {
      stepTrainSimulation(
        0.04,
        eastTrain,
        0.5,
        {
          onTrainDerail: () => {
            derailed = true;
          },
        },
        { throttle: 1, emergencyBrake: false }
      );
      if (derailed) break;
    }
    expect(derailed).toBe(true);
    expect(eastTrain.derailedTimer).toBeGreaterThan(0);

    // E-brake stops an active cab cleanly
    const westDriver = createWestSuburbanTrainState();
    westDriver.playerMode = 'driver';
    westDriver.speedS = 400;
    for (let i = 0; i < 30; i++) {
      stepTrainSimulation(0.05, westDriver, 0.5, undefined, {
        throttle: 0,
        emergencyBrake: true,
      });
    }
    expect(Math.abs(westDriver.speedS)).toBeLessThan(5);
  });

  it('collides across all 4 articulated cars (including trailing coach #3)', () => {
    const train = createInitialTrainState();
    stepTrainSimulation(0.016, train, 0.5);
    const coach3 = train.cars[2];
    const parkedCar = makeMockVehicle(coach3.x, coach3.z);
    const player = makeMockPlayer(100, 100);

    let impactCount = 0;
    resolveTrainCollisions(train, [parkedCar], player, {
      onCrashImpact: () => {
        impactCount++;
      },
    });
    expect(impactCount).toBe(1);
    expect(parkedCar.hp).toBeLessThan(120);
    expect(Math.hypot(parkedCar.x - coach3.x, parkedCar.y - coach3.z)).toBeGreaterThan(20);
  });
});
