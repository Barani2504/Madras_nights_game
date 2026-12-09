import { describe, expect, it, vi } from 'vitest';
import { SeededRng } from '../rng';
import { NpcEntity, PlayerState } from '../simTypes';
import { MissionRunner, MissionStepHooks } from '../systems/missionRunner';
import { LandmarkMarker, MissionData, SaveState } from '../types';
import { DEFAULT_SAVE } from '../save';

const TEST_LANDMARKS: Record<string, LandmarkMarker> = {
  start: { id: 'start', name: 'Start', district: 'harbour_row', x: 100, y: 100 },
  cp1: { id: 'cp1', name: 'CP1', district: 'harbour_row', x: 300, y: 100 },
  cp2: { id: 'cp2', name: 'CP2', district: 'film_street', x: 500, y: 100 },
  gears_garage: { id: 'gears_garage', name: 'Garage', district: 'harbour_row', x: 800, y: 800 },
};

function makePlayer(x = 100, y = 100): PlayerState {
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

function makeHooks(): MissionStepHooks {
  return {
    onTriggerWanted: vi.fn(),
    onSpawnMissionVehicle: vi.fn(),
    onSpawnMissionEnemies: vi.fn(),
    onSpawnMissionAllies: vi.fn(),
    onObjectiveAudio: vi.fn(),
    onSpawnBurst: vi.fn(),
    onToast: vi.fn(),
    onTimeExpired: vi.fn(),
    onMissionFinished: vi.fn(),
  };
}

describe('MissionRunner', () => {
  it('progresses through ENTER_VEHICLE -> KILL_TARGET -> ESCAPE_WANTED -> GO_TO and awards rewards', () => {
    const runner = new MissionRunner(new SeededRng(42), TEST_LANDMARKS);
    const player = makePlayer(100, 100);
    const hooks = makeHooks();
    const save: SaveState = { ...DEFAULT_SAVE, unlockedWeapons: ['fists'] };

    const mission: MissionData = {
      id: 'm03_test',
      number: 3,
      act: 1,
      title: 'Test Heist',
      subtitle: 'Act 1',
      district: 'harbour_row',
      startMarker: 'start',
      introCutscene: [],
      rewardCash: 1200,
      unlocksWeapon: 'pistol',
      objectives: [
        { type: 'ENTER_VEHICLE', text: 'Get in sedan', targetMarker: 'start', spawnVehicle: 'rusty_sedan' },
        { type: 'KILL_TARGET', text: 'Clear enemies', targetMarker: 'cp1', value: 2, enemyGroup: 'loan_sharks', triggerWanted: 2 },
        { type: 'ESCAPE_WANTED', text: 'Lose heat', targetMarker: 'cp2' },
        { type: 'GO_TO', text: 'Reach finish', targetMarker: 'cp2' },
      ],
    };

    runner.start(mission, player, hooks);
    expect(hooks.onSpawnMissionVehicle).toHaveBeenCalledWith(156, 118, 'rusty_sedan');
    expect(runner.getCurrentObjective()?.type).toBe('ENTER_VEHICLE');

    // Wrong vehicle should not advance
    expect(runner.notifyEnteredVehicle('taxi', player, save, hooks)).toBe(false);
    // Correct vehicle advances to KILL_TARGET
    expect(runner.notifyEnteredVehicle('rusty_sedan', player, save, hooks)).toBe(true);
    expect(runner.getCurrentObjective()?.type).toBe('KILL_TARGET');
    expect(hooks.onTriggerWanted).toHaveBeenCalledWith(2);
    expect(hooks.onSpawnMissionEnemies).toHaveBeenCalledWith(300, 100, 2, 'loan_sharks');

    // While 1 mission enemy remains, objective does not finish
    const remainingEnemy: NpcEntity = {
      id: 1,
      x: 300,
      y: 100,
      prevX: 300,
      prevY: 100,
      vx: 0,
      vy: 0,
      angle: 0,
      prevAngle: 0,
      hp: 50,
      maxHp: 50,
      role: 'enemy',
      shirtColor: '#fff',
      hasUmbrella: false,
      umbrellaColor: '#000',
      weapon: 'pistol',
      fireCooldown: 1,
      aiTimer: 0,
      windupTimer: 0,
      hitFlash: 0,
      targetX: 300,
      targetY: 100,
      isMissionTarget: true,
    };
    runner.update(0.1, player, 2, [remainingEnemy], save, hooks);
    expect(runner.getCurrentObjective()?.type).toBe('KILL_TARGET');
    expect(runner.getObjectiveProgressText([remainingEnemy], 2)).toBe('1/2 Targets');

    // Once all targets eliminated -> ESCAPE_WANTED
    runner.update(0.1, player, 2, [], save, hooks);
    expect(runner.getCurrentObjective()?.type).toBe('ESCAPE_WANTED');

    // Still wanted -> stays on ESCAPE_WANTED
    runner.update(0.1, player, 1, [], save, hooks);
    expect(runner.getCurrentObjective()?.type).toBe('ESCAPE_WANTED');

    // Heat cleared -> advances to GO_TO
    runner.update(0.1, player, 0, [], save, hooks);
    expect(runner.getCurrentObjective()?.type).toBe('GO_TO');

    // Move player onto cp2 -> finishes mission
    player.x = 500;
    player.y = 100;
    runner.update(0.1, player, 0, [], save, hooks);

    expect(runner.activeMission).toBeNull();
    expect(hooks.onMissionFinished).toHaveBeenCalledTimes(1);
    const [, updatedSave] = (hooks.onMissionFinished as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(updatedSave.cash).toBe(DEFAULT_SAVE.cash + 1200);
    expect(updatedSave.completedMissionIds).toContain('m03_test');
    expect(updatedSave.unlockedWeapons).toContain('pistol');
    expect(updatedSave.currentMissionIndex).toBe(3);
  });

  it('handles RACE_CHECKPOINTS and triggers onTimeExpired when timer hits 0', () => {
    const runner = new MissionRunner(new SeededRng(7), TEST_LANDMARKS);
    const player = makePlayer(100, 100);
    const hooks = makeHooks();
    const save: SaveState = { ...DEFAULT_SAVE };

    const raceMission: MissionData = {
      id: 's05_race',
      number: 105,
      act: 0,
      isSide: true,
      title: 'Circuit',
      subtitle: 'Side',
      district: 'harbour_row',
      startMarker: 'start',
      introCutscene: [],
      rewardCash: 500,
      objectives: [
        {
          type: 'RACE_CHECKPOINTS',
          text: 'Hit checkpoints',
          targetMarker: 'cp1',
          waypoints: ['cp1', 'cp2'],
          timeLimit: 10,
        },
      ],
    };

    runner.start(raceMission, player, hooks);
    expect(runner.getCurrentWaypoint()).toEqual({ x: 300, y: 100 });

    // Hit first checkpoint
    player.x = 300;
    player.y = 100;
    runner.update(2, player, 0, [], save, hooks);
    expect(runner.raceWaypointIdx).toBe(1);
    expect(runner.getCurrentWaypoint()).toEqual({ x: 500, y: 100 });

    // Let timer expire before reaching second checkpoint
    runner.update(9, player, 0, [], save, hooks);
    expect(hooks.onTimeExpired).toHaveBeenCalledTimes(1);
  });

  it('handles INTERACT proximity check and SURVIVE_TIME countdown', () => {
    const runner = new MissionRunner(new SeededRng(99), TEST_LANDMARKS);
    const player = makePlayer(900, 900);
    const hooks = makeHooks();
    const save: SaveState = { ...DEFAULT_SAVE };

    const mission: MissionData = {
      id: 'm_interact_survive',
      number: 1,
      act: 1,
      title: 'Hold Out',
      subtitle: 'Act 1',
      district: 'harbour_row',
      startMarker: 'start',
      introCutscene: [],
      rewardCash: 300,
      objectives: [
        { type: 'INTERACT', text: 'Interact at start', targetMarker: 'start' },
        { type: 'SURVIVE_TIME', text: 'Hold 5s', targetMarker: 'start', value: 5 },
      ],
    };

    runner.start(mission, player, hooks);
    // Too far to interact
    expect(runner.tryCompleteInteract(player, save, hooks)).toBe(false);

    // Move close and interact
    player.x = 120;
    player.y = 110;
    expect(runner.tryCompleteInteract(player, save, hooks)).toBe(true);
    expect(runner.getCurrentObjective()?.type).toBe('SURVIVE_TIME');

    // Advance 5.5s -> finishes mission
    runner.update(5.5, player, 0, [], save, hooks);
    expect(hooks.onMissionFinished).toHaveBeenCalledTimes(1);
  });
});
