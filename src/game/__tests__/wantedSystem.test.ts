import { describe, expect, it, vi } from 'vitest';
import { SeededRng } from '../rng';
import { NpcEntity, PlayerState } from '../simTypes';
import { WantedSystem, WantedUpdateHooks } from '../systems/wantedSystem';

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    x: 1000,
    y: 1000,
    prevX: 1000,
    prevY: 1000,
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
    ...overrides,
  };
}

function makeHooks(lockedHeat = false): WantedUpdateHooks {
  return {
    lockedHeat,
    onSirenChirp: vi.fn(),
    onHeatCleared: vi.fn(),
    onPlayerBusted: vi.fn(),
    onSpawnPoliceCruiser: vi.fn(),
    onSpawnPoliceOfficer: vi.fn(),
  };
}

describe('WantedSystem', () => {
  it('escalates heat to 1-5 stars and caps at 5', () => {
    const wanted = new WantedSystem(new SeededRng(123));
    const onEscalate = vi.fn();

    wanted.addHeat(18, onEscalate);
    expect(wanted.level).toBe(1);
    expect(onEscalate).toHaveBeenCalledTimes(1);

    wanted.addHeat(30, onEscalate); // heat 48 -> 3 stars
    expect(wanted.level).toBe(3);
    expect(onEscalate).toHaveBeenCalledTimes(2);

    wanted.addHeat(500, onEscalate); // capped at 100 -> 5 stars
    expect(wanted.heat).toBe(100);
    expect(wanted.level).toBe(5);
  });

  it('cools down wanted level when police are out of sight and clears completely', () => {
    const wanted = new WantedSystem(new SeededRng(456));
    wanted.setLevel(1);
    const player = makePlayer();
    const hooks = makeHooks(false);
    const npcs: NpcEntity[] = [];

    // Advance past 1★ evade cooldown with no cops nearby
    for (let i = 0; i < 24; i++) {
      if (wanted.level === 0) break;
      wanted.update(1.0, player, [], npcs, hooks);
    }

    expect(wanted.level).toBe(0);
    expect(wanted.heat).toBe(0);
    expect(hooks.onHeatCleared).toHaveBeenCalledTimes(1);
  });

  it('prevents cooldown when lockedHeat is active (Mission 25 finale)', () => {
    const wanted = new WantedSystem(new SeededRng(456));
    wanted.setLevel(5);
    const player = makePlayer();
    const hooks = makeHooks(true);

    wanted.update(30, player, [], [], hooks);
    expect(wanted.level).toBe(5);
    expect(hooks.onHeatCleared).not.toHaveBeenCalled();
  });

  it('delays initial police arrival realistically and staggers officers after cruisers', () => {
    const wanted = new WantedSystem(new SeededRng(789));
    wanted.setLevel(2);
    const player = makePlayer();
    const hooks = makeHooks(false);

    // Police must NOT spawn instantly right after a crime
    wanted.update(0.5, player, [], [], hooks);
    expect(hooks.onSpawnPoliceCruiser).not.toHaveBeenCalled();
    expect(hooks.onSpawnPoliceOfficer).not.toHaveBeenCalled();
    expect(wanted.phase).toBe('dispatching');

    // Cruiser rolls in once dispatch delay elapses (~6.2s in Harbour Row), while foot officer is still staggered
    for (let i = 0; i < 65; i++) {
      wanted.update(0.1, player, [], [], hooks);
    }
    expect(hooks.onSpawnPoliceCruiser).toHaveBeenCalledTimes(1);
    expect(hooks.onSpawnPoliceOfficer).not.toHaveBeenCalled();

    // Foot officer deploys after the stagger window
    for (let i = 0; i < 45; i++) {
      wanted.update(0.1, player, [], [], hooks);
    }
    expect(hooks.onSpawnPoliceOfficer).toHaveBeenCalledTimes(1);
  });

  it('triggers BUSTED when player is low HP and slow next to a police officer', () => {
    const wanted = new WantedSystem(new SeededRng(321));
    wanted.setLevel(2);
    const player = makePlayer({ hp: 18, vx: 5, vy: 0 });
    const hooks = makeHooks(false);
    const cop: NpcEntity = {
      id: 99,
      x: 1015,
      y: 1000,
      prevX: 1015,
      prevY: 1000,
      vx: 0,
      vy: 0,
      angle: 0,
      prevAngle: 0,
      hp: 55,
      maxHp: 55,
      role: 'police',
      shirtColor: '#38bdf8',
      hasUmbrella: false,
      umbrellaColor: '#000',
      weapon: 'pistol',
      fireCooldown: 1,
      aiTimer: 0,
      windupTimer: 0,
      hitFlash: 0,
      targetX: 1000,
      targetY: 1000,
    };

    wanted.update(0.1, player, [], [cop], hooks);
    expect(hooks.onPlayerBusted).toHaveBeenCalledTimes(1);
  });
});
