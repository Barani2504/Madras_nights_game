import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SeededRng } from '../rng';
import { EnvironmentSystem } from '../systems/environment';
import { computeTwilightLampWarmup } from '../systems/weatherAtmosphere';
import { QUALITY_PRESET_SPECS, resolveQualityPreset } from '../render/qualityPresets';
import { ThreeModelFactory } from '../render/threeModels';
import { CharacterAnimController } from '../render/characterRig';
import { VehicleSuspensionController, applyVehicleWetPaint } from '../render/vehicleRig';
import {
  classifySimAiLod,
  countEmergencyResponders,
  createScheduleGoalScratch,
  getBusStopPoints,
  getMadrasScheduleAnchors,
  propagateCivilianPanicWave,
  resolveAdaptivePopulationCaps,
  resolvePedestrianScheduleGoal,
  selectEmergencyResponderKind,
} from '../systems/worldSimulation';
import {
  createSmartTrafficScratch,
  evaluateSmartTrafficBehavior,
  stepEmergencyResponderVehicle,
} from '../systems/trafficSimulation';
import { WantedSystem } from '../systems/wantedSystem';
import {
  INTERIOR_CELL_SPECS,
  createActiveInteriorState,
  getInteriorSpawnPosition,
  isBlockedInsideInterior,
  isNearInteriorCounter,
  isNearInteriorExit,
} from '../world/interiors';
import { SHOPS } from '../worldData';
import type { NpcEntity, PlayerState, VehicleEntity } from '../simTypes';
import type { GameSettings } from '../types';

function makeSettings(rainIntensity: GameSettings['rainIntensity'] = 'monsoon'): GameSettings {
  return {
    crtScanlines: false,
    rainIntensity,
    muted: false,
    radioEnabled: true,
    sandboxUnlockAll: false,
    qualityPreset: 'high',
    reducedFlashing: false,
    screenShake: true,
  };
}

function makeNpc(id: number, x: number, y: number, pedState: NpcEntity['pedState'] = 'wander'): NpcEntity {
  return {
    id,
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
    role: 'civilian',
    shirtColor: '#d97706',
    hasUmbrella: false,
    umbrellaColor: '#1f2937',
    weapon: 'fists',
    fireCooldown: 0,
    aiTimer: 0,
    windupTimer: 0,
    hitFlash: 0,
    targetX: x,
    targetY: y,
    pedState,
    pedStateTimer: 0,
  };
}

function makeVehicle(id: number, kind: VehicleEntity['kind'], x: number, y: number): VehicleEntity {
  return {
    id,
    kind,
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
    isTraffic: true,
    isPolice: false,
    driverIsPlayer: false,
    airTimer: 0,
    sirenPhase: 0,
    aiLaneDir: 0,
    aiTurnCooldown: 0,
    hornCooldown: 0,
    hitFlash: 0,
  };
}

function makePlayer(x: number, y: number): PlayerState {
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
    weapon: 'fists',
    attackCooldown: 0,
    meleeSwingTimer: 0,
    hitFlash: 0,
    vehicleId: null,
    walkCycle: 0,
  };
}

function makeDummyShadowTex(): THREE.CanvasTexture {
  return new THREE.CanvasTexture(null as unknown as HTMLCanvasElement);
}

describe('Daytime Lighting Fix & Realistic Madras Rain Cadence', () => {
  it('starts dry (clear) with zero active rain and spends most of a default monsoon cycle dry', () => {
    const env = new EnvironmentSystem(new SeededRng(1987));
    const initial = env.getState();
    expect(initial.weather).toBe('clear');
    expect(initial.rainDensity).toBe(0);

    const settings = makeSettings('monsoon');
    let clearSeconds = 0;
    let rainSeconds = 0;
    const totalSeconds = 2400;
    for (let s = 0; s < totalSeconds; s++) {
      const st = env.update(1.0, settings);
      if (st.weather === 'clear') clearSeconds++;
      else rainSeconds++;
    }
    // Must not rain endlessly: at least 50% of the coastal cycle is dry clear weather
    expect(clearSeconds).toBeGreaterThan(totalSeconds * 0.5);
    expect(rainSeconds).toBeGreaterThan(60);
  });

  it('keeps daytime clear lamp warmup low while allowing monsoon storm overcast ramp', () => {
    const noonClear = computeTwilightLampWarmup(13.0, 'clear', 0.18);
    const noonStorm = computeTwilightLampWarmup(13.0, 'heavy_monsoon', 0.92);
    const midnight = computeTwilightLampWarmup(0.0, 'clear', 0.25);
    expect(noonClear).toBeLessThanOrEqual(0.15);
    expect(noonStorm).toBeGreaterThan(noonClear + 0.25);
    expect(midnight).toBeGreaterThan(0.95);
  });
});

describe('Upgraded Human & Vehicle Models + Full Animations', () => {
  it('builds sleek athletic human proportions with articulated limbs & social/combat animations', () => {
    const models = new ThreeModelFactory(makeDummyShadowTex());
    const rig = models.createCharacter('kai', false, true, 1);
    // Sleek athletic shoulders instead of wide Roblox-like blocks (arm anchor on Z axis in +X forward rig)
    expect(Math.abs(rig.leftArm.position.z)).toBeLessThan(3.2);
    expect(Math.abs(rig.rightArm.position.z)).toBeLessThan(3.2);

    const anim = new CharacterAnimController();
    // 1. Two-handed shotgun aim raises both arms cleanly
    const aimData = anim.applyToRig(rig, {
      speed: 20,
      walkCycle: 1.0,
      worldTime: 1.0,
      entityId: 1,
      isDodging: false,
      meleeSwingTimer: 0,
      shootAnimTimer: 0.18,
      hitFlash: 0,
      isPanicking: false,
      isCallingPolice: false,
      hasUmbrella: false,
      dt: 0.1,
      twoHandedWeapon: true,
    });
    expect(aimData.state).toBe('aim_shoot');
    expect(rig.rightArm.rotation.z).toBeGreaterThan(0.5);
    expect(rig.leftArm.rotation.z).toBeGreaterThan(0.4);

    // 2. 360-degree tucked dodge roll pitches body cleanly
    const rollData = anim.applyToRig(rig, {
      speed: 150,
      walkCycle: 2.0,
      worldTime: 1.5,
      entityId: 1,
      isDodging: true,
      meleeSwingTimer: 0,
      shootAnimTimer: 0,
      hitFlash: 0,
      isPanicking: false,
      isCallingPolice: false,
      hasUmbrella: false,
      dt: 0.08,
    });
    expect(rollData.state).toBe('dodge_roll');
    expect(Math.abs(rig.bodyGroup.rotation.z)).toBeGreaterThan(0.2);

    // 3. Social activities (tea_sip & late-night pavement sleep)
    let teaData = anim.applyToRig(rig, {
      speed: 0,
      walkCycle: 0,
      worldTime: 2.0,
      entityId: 2,
      isDodging: false,
      meleeSwingTimer: 0,
      shootAnimTimer: 0,
      hitFlash: 0,
      isPanicking: false,
      isCallingPolice: false,
      hasUmbrella: false,
      dt: 0.1,
      socialActivity: 'tea_sip',
    });
    for (let f = 0; f < 5; f++) {
      teaData = anim.applyToRig(rig, {
        speed: 0,
        walkCycle: 0,
        worldTime: 2.0 + f * 0.1,
        entityId: 2,
        isDodging: false,
        meleeSwingTimer: 0,
        shootAnimTimer: 0,
        hitFlash: 0,
        isPanicking: false,
        isCallingPolice: false,
        hasUmbrella: false,
        dt: 0.1,
        socialActivity: 'tea_sip',
      });
    }
    expect(teaData.state).toBe('tea_sip');
    expect(rig.rightArm.rotation.z).toBeGreaterThan(0.4);

    const sleepData = anim.applyToRig(rig, {
      speed: 0,
      walkCycle: 0,
      worldTime: 2.5,
      entityId: 3,
      isDodging: false,
      meleeSwingTimer: 0,
      shootAnimTimer: 0,
      hitFlash: 0,
      isPanicking: false,
      isCallingPolice: false,
      hasUmbrella: false,
      dt: 0.25,
      socialActivity: 'sleep',
    });
    expect(sleepData.state).toBe('sleep_pavement');
    expect(Math.abs(rig.bodyGroup.rotation.z)).toBeGreaterThan(0.7);

    // 4. Ragdoll-lite death slump drops body smoothly toward ground
    const fallData = anim.applyToRig(rig, {
      speed: 0,
      walkCycle: 0,
      worldTime: 3.0,
      entityId: 4,
      isDodging: false,
      meleeSwingTimer: 0,
      shootAnimTimer: 0,
      hitFlash: 0,
      isPanicking: false,
      isCallingPolice: false,
      hasUmbrella: false,
      dt: 0.25,
      isFallen: true,
    });
    expect(fallData.state).toBe('fall');
    expect(Math.abs(rig.bodyGroup.rotation.z)).toBeGreaterThan(0.5);
    models.dispose();
  });

  it('builds articulated vehicle rigs with steering wheel, driver arms, swinging doors, and daylight-safe PBR', () => {
    const models = new ThreeModelFactory(makeDummyShadowTex());
    const rig = models.createVehicle('rusty_sedan', true, 7);
    expect(rig.steeringWheel).toBeDefined();
    expect(rig.leftDoorPivot).toBeDefined();
    expect(rig.rightDoorPivot).toBeDefined();
    expect(rig.driverArmL).toBeDefined();
    expect(rig.driverArmR).toBeDefined();

    const susp = new VehicleSuspensionController();
    rig.doorOpenAmount = 1.0;
    // Step twice with turning angle delta so steerAngle deflects cleanly
    susp.applyToRig(10, rig, 120, 0.0, 1.0, false, false, 1.0, 0.2, 1 / 60);
    susp.applyToRig(10, rig, 120, 0.14, 1.0, false, false, 1.016, 0.2, 1 / 60);
    expect(Math.abs(rig.steeringWheel!.rotation.x)).toBeGreaterThan(0.05);
    expect(Math.abs(rig.rightDoorPivot!.rotation.y)).toBeGreaterThan(0.7);

    // Calibrated daylight envMapIntensity (never nuclear mirror-white)
    applyVehicleWetPaint(rig, 0.18);
    expect(rig.chassisMat.envMapIntensity).toBeLessThanOrEqual(1.25);
    models.dispose();
  });
});

describe('Stage 5: Adaptive Population, Daily Schedules, Social Life & AI LOD', () => {
  it('keeps Low & Software-GL strictly lightweight while scaling Medium/High/Ultra population caps', () => {
    expect(QUALITY_PRESET_SPECS.low.maxAmbientPedestrians).toBe(26);
    expect(QUALITY_PRESET_SPECS.low.maxAmbientTraffic).toBe(18);
    expect(QUALITY_PRESET_SPECS.low.socialSchedulesEnabled).toBe(false);
    expect(QUALITY_PRESET_SPECS.low.smartTrafficEnabled).toBe(false);
    expect(QUALITY_PRESET_SPECS.low.emergencyRespondersEnabled).toBe(false);

    const soft = resolveQualityPreset('ultra', true);
    expect(soft.maxAmbientPedestrians).toBe(26);
    expect(soft.maxAmbientTraffic).toBe(18);
    expect(soft.socialSchedulesEnabled).toBe(false);

    expect(QUALITY_PRESET_SPECS.high.maxAmbientPedestrians).toBe(96);
    expect(QUALITY_PRESET_SPECS.high.maxAmbientTraffic).toBe(34);
    expect(QUALITY_PRESET_SPECS.ultra.maxAmbientPedestrians).toBe(120);
    expect(QUALITY_PRESET_SPECS.ultra.maxAmbientTraffic).toBe(40);
    expect(QUALITY_PRESET_SPECS.ultra.socialSchedulesEnabled).toBe(true);
    expect(QUALITY_PRESET_SPECS.ultra.smartTrafficEnabled).toBe(true);
    expect(QUALITY_PRESET_SPECS.ultra.emergencyRespondersEnabled).toBe(true);

    const rush = resolveAdaptivePopulationCaps(120, 40, 18.5);
    const late = resolveAdaptivePopulationCaps(120, 40, 2.0);
    expect(rush.targetPedestrians).toBe(120);
    expect(rush.targetTraffic).toBe(40);
    expect(late.targetPedestrians).toBeLessThan(rush.targetPedestrians);
    expect(late.targetTraffic).toBeLessThan(rush.targetTraffic);
  });

  it('classifies AI LOD tiers cleanly by squared distance', () => {
    expect(classifySimAiLod(300 * 300)).toBe(0);
    expect(classifySimAiLod(1000 * 1000)).toBe(1);
    expect(classifySimAiLod(1700 * 1700)).toBe(2);
  });

  it('produces deterministic 24-hour Madras daily schedules across dawn, midday, evening, and late night', () => {
    expect(getMadrasScheduleAnchors().length).toBeGreaterThanOrEqual(10);
    const scratch = createScheduleGoalScratch();

    const dawnActivities = new Set<string>();
    const middayActivities = new Set<string>();
    const eveningPhases = new Set<string>();
    const nightActivities = new Set<string>();

    for (let id = 1; id <= 30; id++) {
      resolvePedestrianScheduleGoal(id, 7.0, 2400, 2200, scratch);
      dawnActivities.add(scratch.activity);

      resolvePedestrianScheduleGoal(id, 12.0, 2400, 2200, scratch);
      middayActivities.add(scratch.activity);

      resolvePedestrianScheduleGoal(id, 18.2, 2400, 2200, scratch);
      eveningPhases.add(scratch.phaseLabel);

      resolvePedestrianScheduleGoal(id, 2.0, 2400, 2200, scratch);
      nightActivities.add(scratch.activity);
    }

    expect(dawnActivities.has('tea_sip') || dawnActivities.has('queue')).toBe(true);
    expect(dawnActivities.has('vendor')).toBe(true);
    expect(middayActivities.has('queue')).toBe(true);
    expect(eveningPhases.has('Evening Marina Beach')).toBe(true);
    expect(eveningPhases.has('Cinema Showtime')).toBe(true);
    expect(nightActivities.has('sleep')).toBe(true);
  });

  it('propagates civilian panic waves and selects appropriate emergency responder kinds', () => {
    const fleeing = makeNpc(1, 100, 100, 'flee');
    fleeing.vx = 120;
    const calmNear = makeNpc(2, 160, 110, 'wander');
    const calmFar = makeNpc(3, 600, 600, 'wander');

    const panicked = propagateCivilianPanicWave([fleeing, calmNear, calmFar], 115);
    expect(panicked).toBe(1);
    expect(calmNear.pedState).toBe('flee');
    expect(calmFar.pedState).toBe('wander');

    expect(selectEmergencyResponderKind('explosion')).toBe('fire_engine');
    expect(selectEmergencyResponderKind('crash')).toBe('ambulance');
    expect(countEmergencyResponders([makeVehicle(1, 'rusty_sedan', 0, 0)])).toBe(0);
    const amb = makeVehicle(2, 'armoured_van', 0, 0);
    amb.responderKind = 'ambulance';
    expect(countEmergencyResponders([amb])).toBe(1);
  });
});

describe('Stage 5: Smart Traffic, Emergency Responders & Police Search Zones', () => {
  it('executes overtaking, Bajaj auto weaving, MTC bus-stop dwells, and jam honks deterministically', () => {
    const rng = new SeededRng(42);
    const out = createSmartTrafficScratch();

    // 1. Overtaking a slow blocker when adjacent lane is open
    const auto = makeVehicle(10, 'auto_rickshaw', 500, 500);
    const slowCar = makeVehicle(11, 'rusty_sedan', 560, 500);
    slowCar.vx = 25;
    evaluateSmartTrafficBehavior(0.1, auto, [auto, slowCar], true, false, slowCar, 5.0, rng, out);
    expect(out.isOvertaking).toBe(true);
    expect(Math.abs(auto.targetLaneOffset ?? 0)).toBeGreaterThan(10);

    // 2. MTC bus pauses at a designated Madras bus stop, then enters departure cooldown
    const stop = getBusStopPoints()[0];
    const bus = makeVehicle(20, 'armoured_van', stop.x + 8, stop.y + 4);
    evaluateSmartTrafficBehavior(0.1, bus, [bus], false, false, null, 10.0, rng, out);
    expect(out.isAtBusStop).toBe(true);
    expect(out.speedMultiplier).toBe(0);
    // Advance past 4.2s dwell -> enters negative cooldown so it departs cleanly
    evaluateSmartTrafficBehavior(4.5, bus, [bus], false, false, null, 14.5, rng, out);
    expect(bus.busStopTimer ?? 0).toBeLessThan(0);

    // 3. Frustrated honk escalation during a traffic jam
    const jammed = makeVehicle(30, 'rusty_sedan', 1200, 1200);
    jammed.jamTimer = 2.5;
    jammed.hornCooldown = 0;
    evaluateSmartTrafficBehavior(0.1, jammed, [jammed], true, false, null, 20.0, rng, out);
    expect(out.shouldHonk).toBe(true);
  });

  it('routes emergency responder vehicles toward the incident and releases them after dwell', () => {
    const amb = makeVehicle(40, 'armoured_van', 0, 0);
    amb.responderKind = 'ambulance';
    amb.responderTargetX = 300;
    amb.responderTargetY = 0;
    amb.responderDwellTimer = 2.0;

    stepEmergencyResponderVehicle(0.5, amb);
    expect(amb.vx).toBeGreaterThan(100);

    // Arrive at scene and finish dwell -> returns to normal traffic
    amb.x = 290;
    amb.y = 0;
    stepEmergencyResponderVehicle(2.5, amb);
    expect(amb.responderKind).toBeUndefined();
    expect(amb.isTraffic).toBe(true);
  });

  it('tracks Last-Known-Position (LKP) search zones in WantedSystem and clears them on reset', () => {
    const wanted = new WantedSystem(new SeededRng(99));
    const player = makePlayer(2400, 1800);
    wanted.addHeat(24);
    expect(wanted.level).toBeGreaterThanOrEqual(1);

    // Keep player out of sight for 2.2s -> LKP search zone activates around (2400, 1800)
    const hooks = {
      lockedHeat: false,
      onSirenChirp: () => {},
      onHeatCleared: () => {},
      onPlayerBusted: () => {},
      onSpawnPoliceCruiser: () => {},
      onSpawnPoliceOfficer: () => {},
    };
    for (let i = 0; i < 22; i++) {
      wanted.update(0.1, player, [], [], hooks);
    }
    const sz = wanted.getSearchZone();
    expect(sz.active).toBe(true);
    expect(sz.x).toBe(2400);
    expect(sz.y).toBe(1800);
    expect(sz.radius).toBeGreaterThan(220);

    wanted.reset();
    expect(wanted.getSearchZone().active).toBe(false);
  });
});

describe('Stage 5: Real Enterable 3D Interior Cells', () => {
  it('provides isolated 3D interior rooms for all 4 venue kinds with wall/counter collision and exit triggers', () => {
    expect(Object.keys(INTERIOR_CELL_SPECS).sort()).toEqual(['clothing', 'garage', 'safehouse', 'weapon']);

    const shop = SHOPS[0];
    const interior = createActiveInteriorState(shop, 1450, 2120, 1.25);
    expect(interior.exitWorldX).toBe(1450);
    expect(interior.exitWorldY).toBe(2120);
    expect(interior.exitWorldAngle).toBe(1.25);

    const spawn = getInteriorSpawnPosition(interior);
    expect(isBlockedInsideInterior(interior, spawn.x, spawn.y)).toBe(false);
    // Walking past outer walls is blocked
    expect(isBlockedInsideInterior(interior, interior.originX + interior.roomWidth, interior.originY)).toBe(true);
    // Walking through the solid wooden service counter is blocked
    expect(isBlockedInsideInterior(interior, interior.counterX, interior.counterY - 18)).toBe(true);
    // Counter and Exit proximity checks
    expect(isNearInteriorCounter(interior, interior.counterX, interior.counterY)).toBe(true);
    expect(isNearInteriorExit(interior, interior.exitDoorX, interior.exitDoorY)).toBe(true);
  });
});
