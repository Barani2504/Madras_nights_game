import { describe, expect, it, vi } from 'vitest';
import { MAIN_MISSIONS, SIDE_MISSIONS } from '../missions';
import { SeededRng } from '../rng';
import { computeCompletionStats, DEFAULT_SAVE } from '../save';
import {
  BulletEntity,
  CameraState,
  FireZone,
  NpcEntity,
  PlayerState,
  SpikeStripEntity,
  ThrownProjectile,
  VehicleEntity,
  WorldCollision,
} from '../simTypes';
import { SpatialHashGrid } from '../spatialGrid';
import { AiHooks, AiSystem } from '../systems/ai';
import { CombatHooks, CombatSystem } from '../systems/combat';
import { MissionRunner, MissionStepHooks } from '../systems/missionRunner';
import { VehiclePhysicsHooks, VehiclePhysicsSystem } from '../systems/vehiclePhysics';
import { BuildingRect, LandmarkMarker, MissionData, SaveState } from '../types';
import {
  BAY_EAST_X,
  FILM_REELS,
  LANDMARKS,
  SEA_START_Y,
  STUNT_RAMPS,
  VEHICLE_SPECS,
  WEAPONS,
} from '../worldData';

const TEST_LANDMARKS: Record<string, LandmarkMarker> = {
  start: { id: 'start', name: 'Start', district: 'harbour_row', x: 200, y: 200 },
  mid: { id: 'mid', name: 'Mid', district: 'film_street', x: 450, y: 200 },
  end: { id: 'end', name: 'End', district: 'marina_hills', x: 700, y: 200 },
  drop_a: { id: 'drop_a', name: 'Drop A', district: 'harbour_row', x: 320, y: 200 },
  drop_b: { id: 'drop_b', name: 'Drop B', district: 'old_town', x: 520, y: 200 },
  drop_c: { id: 'drop_c', name: 'Drop C', district: 'film_street', x: 720, y: 200 },
};

function makePlayer(x = 200, y = 200): PlayerState {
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
    dodgeTimer: 0,
    dodgeCooldown: 0,
  };
}

function makeCam(): CameraState {
  return { x: 200, y: 200, prevX: 200, prevY: 200, shake: 0, demoTime: 0 };
}

function makeNpc(overrides: Partial<NpcEntity> = {}): NpcEntity {
  return {
    id: 1,
    x: 300,
    y: 200,
    prevX: 300,
    prevY: 200,
    vx: 0,
    vy: 0,
    angle: 0,
    prevAngle: 0,
    hp: 60,
    maxHp: 60,
    role: 'enemy',
    shirtColor: '#ff2e88',
    hasUmbrella: false,
    umbrellaColor: '#000',
    weapon: 'pistol',
    fireCooldown: 0,
    aiTimer: 0,
    windupTimer: 0,
    hitFlash: 0,
    targetX: 300,
    targetY: 200,
    isMissionTarget: true,
    ...overrides,
  };
}

function makeOpenCollision(): WorldCollision {
  return {
    buildingGrid: new SpatialHashGrid<BuildingRect>(128),
    collidesBuilding: () => false,
    isBlockedForFoot: () => false,
    isBlockedForVehicle: () => false,
    isBlockedForBoat: (x: number, y: number, r: number) =>
      x < 40 || y < 40 || (x < BAY_EAST_X - r && y < SEA_START_Y + r),
    findSafeSpotNear: (x: number, y: number) => ({ x, y }),
  };
}

function makeMissionHooks(): MissionStepHooks {
  return {
    onTriggerWanted: vi.fn(),
    onSpawnMissionVehicle: vi.fn(),
    onSpawnMissionEnemies: vi.fn(),
    onSpawnMissionAllies: vi.fn(),
    onSpawnStealthGuards: vi.fn(),
    onSpawnVip: vi.fn(),
    onSpawnFollowTarget: vi.fn(),
    onClearMissionNpcs: vi.fn(),
    onObjectiveAudio: vi.fn(),
    onSpawnBurst: vi.fn(),
    onToast: vi.fn(),
    onTimeExpired: vi.fn(),
    onMissionFailed: vi.fn(),
    onMissionFinished: vi.fn(),
  };
}

function makeCombatHooks(): CombatHooks {
  return {
    onMeleeAudio: vi.fn(),
    onGunshotAudio: vi.fn(),
    onHitAudio: vi.fn(),
    onExplosionAudio: vi.fn(),
    onWastedAudio: vi.fn(),
    onHitstop: vi.fn(),
    onSlowMo: vi.fn(),
    onSpawnBurst: vi.fn(),
    onMuzzleFlash: vi.fn(),
    onNpcKilled: vi.fn(),
    onVipKilled: vi.fn(),
    onAddWantedHeat: vi.fn(),
    onMissionTargetKilled: vi.fn(),
    onCashEarned: vi.fn(),
    onPlayerWasted: vi.fn(),
  };
}

describe('Phase 4 — Mission Objectives, Checkpoints & Gold Medals', () => {
  it('runs STEALTH objective, fails on detection when failOnSpotted=true, and awards Gold Medal when undetected', () => {
    const runner = new MissionRunner(new SeededRng(11), TEST_LANDMARKS);
    const player = makePlayer(200, 200);
    const hooks = makeMissionHooks();
    const save: SaveState = { ...DEFAULT_SAVE, completedMissionIds: [], goldMedalMissionIds: [] };

    const stealthMission: MissionData = {
      id: 'm19_stealth_test',
      number: 19,
      act: 4,
      title: 'Stealth Test',
      subtitle: 'Act 4',
      district: 'marina_hills',
      startMarker: 'start',
      introCutscene: [],
      rewardCash: 2000,
      goldCriteria: { description: 'Finish completely undetected', noSpotted: true },
      objectives: [
        {
          type: 'STEALTH',
          text: 'Slip past guards',
          targetMarker: 'end',
          value: 2,
          failOnSpotted: true,
        },
      ],
    };

    runner.start(stealthMission, player, hooks);
    expect(hooks.onSpawnStealthGuards).toHaveBeenCalledWith(700, 200, 2);

    // Getting spotted triggers mission failure with clear reason
    const guard = makeNpc({ isStealthGuard: true });
    runner.notifyStealthSpotted(guard, [guard], hooks);
    expect(hooks.onMissionFailed).toHaveBeenCalledTimes(1);
    expect(runner.lastFailReason).toMatch(/spotted/i);
    expect(runner.activeMission).toBeNull();

    // Retry from start & finish undetected -> Gold Medal + ₹500 bonus
    runner.start(stealthMission, player, hooks);
    player.x = 700;
    player.y = 200;
    runner.update(1.0, player, 0, [], save, hooks);

    expect(hooks.onMissionFinished).toHaveBeenCalledTimes(1);
    const [, updatedSave, goldEarned] = (hooks.onMissionFinished as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(goldEarned).toBe(true);
    expect(updatedSave.cash).toBe(DEFAULT_SAVE.cash + 2500);
    expect(updatedSave.goldMedalMissionIds).toContain('m19_stealth_test');
  });

  it('progresses DEFEND_WAVES across multiple waves with wave delay', () => {
    const runner = new MissionRunner(new SeededRng(21), TEST_LANDMARKS);
    const player = makePlayer(200, 200);
    const hooks = makeMissionHooks();
    const save: SaveState = { ...DEFAULT_SAVE };

    const defendMission: MissionData = {
      id: 'm08_defend_test',
      number: 8,
      act: 2,
      title: 'Club Holdout',
      subtitle: 'Act 2',
      district: 'film_street',
      startMarker: 'start',
      introCutscene: [],
      rewardCash: 900,
      objectives: [
        {
          type: 'DEFEND_WAVES',
          text: 'Repel 2 waves',
          targetMarker: 'start',
          waves: 2,
          value: 2,
          enemyGroup: 'zafar_gang',
        },
      ],
    };

    runner.start(defendMission, player, hooks);
    expect(runner.waveCurrent).toBe(1);
    expect(runner.waveTotal).toBe(2);
    expect(hooks.onSpawnMissionEnemies).toHaveBeenCalledWith(200, 200, 2, 'zafar_gang');

    // Wave 1 cleared (no mission targets left) -> starts inter-wave delay
    runner.update(0.1, player, 0, [], save, hooks);
    expect(runner.waveDelayTimer).toBeGreaterThan(0);

    // Wait out inter-wave delay -> spawns final Wave 2 (baseCount + 1 = 3 enemies)
    runner.update(3.0, player, 0, [], save, hooks);
    expect(runner.waveCurrent).toBe(2);
    expect(hooks.onSpawnMissionEnemies).toHaveBeenCalledWith(200, 200, 3, 'zafar_gang');

    // Wave 2 cleared -> mission passes
    runner.update(0.1, player, 0, [], save, hooks);
    expect(hooks.onMissionFinished).toHaveBeenCalledTimes(1);
  });

  it('handles ESCORT arrival and VIP elimination failure', () => {
    const runner = new MissionRunner(new SeededRng(33), TEST_LANDMARKS);
    const player = makePlayer(200, 200);
    const hooks = makeMissionHooks();
    const save: SaveState = { ...DEFAULT_SAVE };

    const escortMission: MissionData = {
      id: 'm15_escort_test',
      number: 15,
      act: 3,
      title: 'Escort Meena',
      subtitle: 'Act 3',
      district: 'film_street',
      startMarker: 'start',
      introCutscene: [],
      rewardCash: 1000,
      objectives: [
        {
          type: 'ESCORT',
          text: 'Escort Meena safely',
          targetMarker: 'end',
          vipName: 'Meena',
        },
      ],
    };

    runner.start(escortMission, player, hooks);
    expect(hooks.onSpawnVip).toHaveBeenCalledWith(234, 218, 'Meena');

    const vip = makeNpc({
      role: 'ally',
      isVip: true,
      name: 'Meena',
      x: 690,
      y: 205,
      isMissionTarget: false,
    });

    // VIP killed fails the mission immediately with clear reason
    runner.notifyVipKilled(vip, hooks);
    expect(hooks.onMissionFailed).toHaveBeenCalledTimes(1);
    expect(runner.lastFailReason).toMatch(/Meena/i);

    // Restart and escort VIP to destination
    runner.start(escortMission, player, hooks);
    player.x = 700;
    player.y = 200;
    runner.update(0.1, player, 0, [vip], save, hooks);
    expect(hooks.onMissionFinished).toHaveBeenCalledTimes(1);
  });

  it('handles FOLLOW target distance failure and final destination completion', () => {
    const runner = new MissionRunner(new SeededRng(44), TEST_LANDMARKS);
    const player = makePlayer(200, 200);
    const hooks = makeMissionHooks();
    const save: SaveState = { ...DEFAULT_SAVE };

    const followMission: MissionData = {
      id: 'm14_follow_test',
      number: 14,
      act: 3,
      title: 'Tail Dev',
      subtitle: 'Act 3',
      district: 'film_street',
      startMarker: 'start',
      introCutscene: [],
      rewardCash: 800,
      objectives: [
        {
          type: 'FOLLOW',
          text: 'Keep up with Dev',
          targetMarker: 'end',
          waypoints: ['mid', 'end'],
          vipName: 'Inspector Dev',
          followMaxDist: 300,
        },
      ],
    };

    runner.start(followMission, player, hooks);
    expect(hooks.onSpawnFollowTarget).toHaveBeenCalledTimes(1);

    const target = makeNpc({
      role: 'ally',
      isFollowTarget: true,
      name: 'Inspector Dev',
      x: 650,
      y: 200,
      followWaypoints: [
        { x: 450, y: 200 },
        { x: 700, y: 200 },
      ],
      followIdx: 0,
      isMissionTarget: false,
    });

    // Player too far (>300px) for > 3.8s -> fails with clear reason
    runner.update(5.0, player, 0, [target], save, hooks);
    expect(hooks.onMissionFailed).toHaveBeenCalledTimes(1);
    expect(runner.lastFailReason).toMatch(/lost sight/i);

    // Retry and keep close as target finishes route
    runner.start(followMission, player, hooks);
    target.followIdx = 2;
    target.x = 700;
    target.y = 200;
    player.x = 670;
    player.y = 200;
    runner.update(0.2, player, 0, [target], save, hooks);
    expect(hooks.onMissionFinished).toHaveBeenCalledTimes(1);
  });

  it('handles TIMED_MULTI_DELIVERY in any order and supports checkpoint retry after failure', () => {
    const runner = new MissionRunner(new SeededRng(55), TEST_LANDMARKS);
    const player = makePlayer(200, 200);
    const hooks = makeMissionHooks();
    const save: SaveState = { ...DEFAULT_SAVE };

    const mission: MissionData = {
      id: 'm22_delivery_test',
      number: 22,
      act: 5,
      title: 'Ink and Blood',
      subtitle: 'Act 5',
      district: 'film_street',
      startMarker: 'start',
      introCutscene: [],
      rewardCash: 1500,
      objectives: [
        { type: 'GO_TO', text: 'Reach press van', targetMarker: 'start' },
        {
          type: 'TIMED_MULTI_DELIVERY',
          text: 'Deliver Ledger copies',
          targetMarker: 'drop_a',
          waypoints: ['drop_a', 'drop_b', 'drop_c'],
          timeLimit: 15,
          checkpoint: true,
        },
      ],
    };

    runner.start(mission, player, hooks);
    // Complete objective 0 -> advances to objective 1 (marked checkpoint: true)
    runner.update(0.1, player, 0, [], save, hooks);
    expect(runner.objectiveIdx).toBe(1);
    expect(runner.checkpointIdx).toBe(1);

    // Let timer expire -> fails mission and saves checkpointIdx=1
    runner.update(16, player, 0, [], save, hooks);
    expect(hooks.onMissionFailed).toHaveBeenCalledTimes(1);
    expect(runner.hasCheckpointRetry()).toBe(true);
    expect(runner.lastCheckpointIdx).toBe(1);

    // Retry from checkpoint -> resumes directly on objective 1
    const retryRes = runner.retryFromCheckpoint(player, hooks);
    expect(retryRes).not.toBeNull();
    expect(retryRes?.mission.id).toBe('m22_delivery_test');
    expect(runner.objectiveIdx).toBe(1);

    // Visit drop_c first, then drop_a, then drop_b (any order!)
    player.x = 720;
    player.y = 200;
    runner.update(1, player, 0, [], save, hooks);
    expect(runner.deliveryVisited.size).toBe(1);

    player.x = 320;
    player.y = 200;
    runner.update(1, player, 0, [], save, hooks);
    expect(runner.deliveryVisited.size).toBe(2);

    player.x = 520;
    player.y = 200;
    runner.update(1, player, 0, [], save, hooks);
    expect(hooks.onMissionFinished).toHaveBeenCalledTimes(1);
  });
});

describe('Phase 4 — Weapons, Dodge Roll, Boat Water Physics & Enemy/Boss AI', () => {
  it('fires 6 shotgun pellets, spawns Molotov FireZone burn damage, explodes grenades, and applies dodge i-frames', () => {
    const combat = new CombatSystem(new SeededRng(77), makeOpenCollision());
    const player = makePlayer(200, 200);
    const cam = makeCam();
    const hooks = makeCombatHooks();
    const npcs: NpcEntity[] = [];
    const bullets: BulletEntity[] = [];
    const thrown: ThrownProjectile[] = [];
    const fireZones: FireZone[] = [];

    // Shotgun fires 6 pellets
    player.weapon = 'shotgun';
    combat.performPlayerAttack(player, cam, 0, npcs, bullets, hooks, thrown);
    expect(bullets.length).toBe(WEAPONS.shotgun.pellets);
    expect(bullets.length).toBe(6);

    // Molotov throws projectile -> shatters into burning FireZone -> damages enemy inside
    player.weapon = 'molotov';
    combat.performPlayerAttack(player, cam, 0, npcs, bullets, hooks, thrown);
    expect(thrown.length).toBe(1);
    expect(thrown[0].kind).toBe('molotov');

    for (let i = 0; i < 40; i++) {
      combat.updateThrownAndFire(0.05, player, cam, npcs, thrown, fireZones, hooks);
    }
    expect(fireZones.length).toBeGreaterThanOrEqual(1);

    const enemyInFire = makeNpc({ x: fireZones[0].x, y: fireZones[0].y, hp: 50, maxHp: 50 });
    npcs.push(enemyInFire);
    combat.updateThrownAndFire(0.5, player, cam, npcs, thrown, fireZones, hooks);
    expect(enemyInFire.hp).toBeLessThan(50);

    // Grenade explodes and deals AoE damage
    const grenadeTarget = makeNpc({ id: 2, x: 520, y: 200, hp: 90, maxHp: 90 });
    npcs.push(grenadeTarget);
    combat.throwProjectile('grenade', 510, 200, 0, true, thrown, 10);
    for (let i = 0; i < 35; i++) {
      combat.updateThrownAndFire(0.05, player, cam, npcs, thrown, fireZones, hooks);
    }
    expect(hooks.onExplosionAudio).toHaveBeenCalled();
    expect(grenadeTarget.hp).toBeLessThan(90);

    // Dodge roll grants i-frames against incoming damage
    const hpBefore = player.hp;
    const armourBefore = player.armour;
    player.dodgeTimer = 0.25;
    combat.damagePlayer(player, cam, 40, hooks);
    expect(player.hp).toBe(hpBefore);
    expect(player.armour).toBe(armourBefore);
  });

  it('moves speedboat on Marina Bay water with stern wake spray and ignores road spike strips', () => {
    const physics = new VehiclePhysicsSystem(new SeededRng(88), makeOpenCollision());
    const player = makePlayer(1800, SEA_START_Y + 260);
    player.vehicleId = 1;
    const cam = makeCam();

    const boat: VehicleEntity = {
      id: 1,
      kind: 'speedboat',
      x: 1800,
      y: SEA_START_Y + 260,
      prevX: 1800,
      prevY: SEA_START_Y + 260,
      vx: 0,
      vy: 0,
      angle: 0,
      prevAngle: 0,
      hp: VEHICLE_SPECS.speedboat.maxHp,
      maxHp: VEHICLE_SPECS.speedboat.maxHp,
      driverIsPlayer: true,
      isPolice: false,
      isTraffic: false,
      isMissionVehicle: true,
      sirenPhase: 0,
      hitFlash: 0,
      airTimer: 0,
      aiLaneDir: 0,
      aiTurnCooldown: 0,
    };

    const spike: SpikeStripEntity = {
      id: 1,
      x: 1825,
      y: SEA_START_Y + 260,
      angle: 0,
      length: 110,
      width: 18,
      triggered: false,
    };

    const hooks: VehiclePhysicsHooks = {
      isKeyHeld: (k) => k === 'w',
      onCrashAudio: vi.fn(),
      onHitstop: vi.fn(),
      onAddSkid: vi.fn(),
      onSpawnParticle: vi.fn(),
      onSpawnBurst: vi.fn(),
      onDamageNpc: vi.fn(),
      onAddWantedHeat: vi.fn(),
      onSpikeStripHit: vi.fn(),
    };

    for (let i = 0; i < 30; i++) {
      physics.update(1 / 60, player, cam, 0, [boat], [], hooks, i / 60, [spike]);
    }

    expect(boat.x).toBeGreaterThan(1815);
    expect(boat.tiresPopped).toBeFalsy();
    expect(hooks.onSpikeStripHit).not.toHaveBeenCalled();
    expect(hooks.onSpawnParticle).toHaveBeenCalled();
  });

  it('triggers stealth guard detection, sniper laser shot, and multi-phase boss transitions', () => {
    const ai = new AiSystem(new SeededRng(99), makeOpenCollision());
    const player = makePlayer(380, 200);
    const aiHooks: AiHooks = {
      onFireNpcBullet: vi.fn(),
      onMeleeDamagePlayer: vi.fn(),
      onStealthSpotted: vi.fn(),
      onBossPhaseChange: vi.fn(),
      onBossThrowMolotov: vi.fn(),
    };

    // Stealth guard facing right sees player directly ahead -> alert reaches 100 -> onStealthSpotted
    const guard = makeNpc({
      id: 10,
      x: 260,
      y: 200,
      angle: 0,
      isStealthGuard: true,
      visionRange: 250,
      visionHalfAngle: 0.7,
      alertLevel: 0,
      patrolPoints: [{ x: 260, y: 200 }],
      patrolIdx: 0,
    });
    for (let i = 0; i < 20; i++) {
      ai.update(0.1, i * 0.1, player, [guard], aiHooks);
    }
    expect(aiHooks.onStealthSpotted).toHaveBeenCalled();

    // Sniper charges laser then fires high-speed round
    const sniper = makeNpc({
      id: 11,
      x: 120,
      y: 200,
      archetype: 'sniper',
      sniperCharge: 0,
      fireCooldown: 0,
    });
    for (let i = 0; i < 16; i++) {
      ai.update(0.1, i * 0.1, player, [sniper], aiHooks);
    }
    expect(aiHooks.onFireNpcBullet).toHaveBeenCalled();

    // Multi-phase Rathnavel boss transitions Phase 1 -> Phase 3 and throws Molotov
    const boss = makeNpc({
      id: 12,
      x: 250,
      y: 200,
      role: 'boss',
      archetype: 'boss_rathnavel',
      name: 'Selvam Rathnavel',
      bossPhase: 1,
      bossMolotovCooldown: 0,
      hp: 120, // < 35% of 460 -> enters Phase 3
      maxHp: 460,
      weapon: 'smg',
    });
    ai.update(0.1, 1.0, player, [boss], aiHooks);
    expect(boss.bossPhase).toBe(3);
    expect(aiHooks.onBossPhaseChange).toHaveBeenCalledWith(boss, 3);
    expect(aiHooks.onBossThrowMolotov).toHaveBeenCalled();
  });
});

describe('Phase 4 — Rebuilt Missions, Content Totals & Completion Tracker', () => {
  it('rebuilt missions 6, 8, 12, 15, 19, 21, 22, 23, 24 use Phase 4 mechanics and content counts match targets', () => {
    expect(MAIN_MISSIONS.length).toBe(25);
    expect(FILM_REELS.length).toBe(50);
    expect(STUNT_RAMPS.length).toBe(25);
    expect(VEHICLE_SPECS.speedboat.isBoat).toBe(true);
    expect(LANDMARKS.sundari_pier_water).toBeDefined();

    const byId = new Map(MAIN_MISSIONS.map((m) => [m.id, m]));
    expect(byId.get('m06_premiere_night')?.objectives.some((o) => o.type === 'STEALTH')).toBe(true);
    expect(byId.get('m08_neon_lotus')?.objectives.some((o) => o.type === 'DEFEND_WAVES')).toBe(true);
    expect(
      byId.get('m12_moonlight_crossing')?.objectives.some((o) => o.spawnVehicle === 'speedboat')
    ).toBe(true);
    expect(
      byId.get('m12_moonlight_crossing')?.objectives.some((o) => o.type === 'TIMED_MULTI_DELIVERY')
    ).toBe(true);
    expect(byId.get('m14_rooftop_confession')?.objectives.some((o) => o.type === 'FOLLOW')).toBe(true);
    expect(byId.get('m15_dead_air')?.objectives.some((o) => o.type === 'DEFEND_WAVES')).toBe(true);
    expect(byId.get('m15_dead_air')?.objectives.some((o) => o.type === 'ESCORT')).toBe(true);
    expect(
      byId.get('m19_commissioners_dinner')?.objectives.some((o) => o.type === 'STEALTH' && o.failOnSpotted)
    ).toBe(true);
    expect(byId.get('m21_regals_last_show')?.objectives.some((o) => o.type === 'DEFEND_WAVES')).toBe(true);
    expect(
      byId.get('m22_ink_and_blood')?.objectives.some((o) => o.type === 'TIMED_MULTI_DELIVERY')
    ).toBe(true);
    expect(
      byId.get('m23_port_siege')?.objectives.some((o) => o.enemyGroup === 'boss_captain')
    ).toBe(true);
    expect(
      byId.get('m24_the_lighthouse')?.objectives.some((o) => o.enemyGroup === 'boss_rathnavel')
    ).toBe(true);

    // Side activities include Bay Boat Run and Loan Collection
    const sideIds = SIDE_MISSIONS.map((s) => s.id);
    expect(sideIds).toContain('s08_bay_smuggler_run');
    expect(sideIds).toContain('s09_loan_collection');

    // Completion tracker computes 0% on fresh save and 100% on fully completed save
    const emptyStats = computeCompletionStats(DEFAULT_SAVE);
    expect(emptyStats.totalPct).toBe(0);

    const goldEligible = MAIN_MISSIONS.filter((m) => Boolean(m.goldCriteria));
    const fullSave: SaveState = {
      ...DEFAULT_SAVE,
      completedMissionIds: MAIN_MISSIONS.map((m) => m.id),
      completedSideIds: SIDE_MISSIONS.map((s) => s.id),
      collectedReels: FILM_REELS.map((r) => r.id),
      completedJumps: STUNT_RAMPS.map((j) => j.id),
      goldMedalMissionIds: goldEligible.map((m) => m.id),
    };
    const fullStats = computeCompletionStats(fullSave, {
      storyTotal: MAIN_MISSIONS.length,
      sideTotal: SIDE_MISSIONS.length,
      reelsTotal: FILM_REELS.length,
      jumpsTotal: STUNT_RAMPS.length,
      goldTotal: goldEligible.length,
    });
    expect(fullStats.totalPct).toBe(100);
  });
});
