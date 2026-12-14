import { describe, expect, it, vi } from 'vitest';
import { SeededRng } from '../rng';
import type { NpcEntity, PlayerState, VehicleEntity } from '../simTypes';
import {
  canPoliceUnitSeePlayer,
  computeEvadeCooldownRate,
  computePoliceVehicleSteeringTarget,
  evaluateCrimeEscalation,
  getStarResponseProfile,
} from '../systems/policeRules';
import { WantedSystem, type WantedUpdateHooks } from '../systems/wantedSystem';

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

function makeOfficer(overrides: Partial<NpcEntity> = {}): NpcEntity {
  return {
    id: 500,
    x: 1020,
    y: 1000,
    prevX: 1020,
    prevY: 1000,
    vx: 0,
    vy: 0,
    angle: Math.PI, // facing West toward player at 1000,1000
    prevAngle: Math.PI,
    hp: 52,
    maxHp: 52,
    role: 'police',
    shirtColor: '#38bdf8',
    hasUmbrella: false,
    umbrellaColor: '#000',
    weapon: 'pipe',
    fireCooldown: 1,
    aiTimer: 0,
    windupTimer: 0,
    hitFlash: 0,
    targetX: 1000,
    targetY: 1000,
    ...overrides,
  };
}

function makePoliceCruiser(overrides: Partial<VehicleEntity> = {}): VehicleEntity {
  return {
    id: 700,
    kind: 'police_cruiser',
    x: 1200,
    y: 1000,
    prevX: 1200,
    prevY: 1000,
    vx: 0,
    vy: 0,
    angle: Math.PI,
    prevAngle: Math.PI,
    hp: 150,
    maxHp: 150,
    isTraffic: false,
    isPolice: true,
    driverIsPlayer: false,
    airTimer: 0,
    sirenPhase: 0,
    aiLaneDir: 2,
    aiTurnCooldown: 0,
    hitFlash: 0,
    ...overrides,
  };
}

function makeHooks(overrides: Partial<WantedUpdateHooks> = {}): WantedUpdateHooks {
  return {
    lockedHeat: false,
    onSirenChirp: vi.fn(),
    onHeatCleared: vi.fn(),
    onPlayerBusted: vi.fn(),
    onSpawnPoliceCruiser: vi.fn(),
    onSpawnPoliceOfficer: vi.fn(),
    onSpawnArmouredVan: vi.fn(),
    onDeployRoadblock: vi.fn(),
    ...overrides,
  };
}

describe('GTA Vice City / GTA V Police & Wanted System Optimization', () => {
  it('enforces logical penal-code offense ledger & star caps across 1★ to 5★', () => {
    const wanted = new WantedSystem(new SeededRng(42));

    // Repeated public gunfire / witness reports / car theft / civilian assault MUST cap at 1★!
    for (let i = 0; i < 6; i++) {
      wanted.reportCrime('gunfire_public', { x: 500, y: 500, witnessed: true, worldTime: i * 10 });
      wanted.reportCrime('car_theft', { x: 500, y: 500, witnessed: true, worldTime: i * 10 });
      wanted.reportCrime('witness_report', { x: 500, y: 500, witnessed: true, worldTime: i * 10 });
      wanted.reportCrime('assault_civilian', { x: 500, y: 500, witnessed: true, worldTime: i * 10 });
    }
    expect(wanted.level).toBe(1);

    // 1st civilian kill stays 1★; 2nd escalates to 2★; 4th+ caps strictly at 3★ (NEVER 4★ or 5★!)
    const civOnly = new WantedSystem(new SeededRng(43));
    civOnly.reportCrime('kill_civilian', { x: 500, y: 500, witnessed: true, worldTime: 10 });
    expect(civOnly.level).toBe(1);
    civOnly.reportCrime('kill_civilian', { x: 500, y: 500, witnessed: true, worldTime: 14 });
    expect(civOnly.level).toBe(2);
    civOnly.reportCrime('kill_civilian', { x: 500, y: 500, witnessed: true, worldTime: 18 });
    expect(civOnly.level).toBe(2);
    for (let i = 0; i < 6; i++) {
      civOnly.reportCrime('kill_civilian', { x: 500, y: 500, witnessed: true, worldTime: 25 + i * 3 });
    }
    expect(civOnly.level).toBe(3);

    // Ramming a police cruiser: 1st accidental bump = 1★, 2nd+ = 2★ (capped at 2★)
    const ramTest = new WantedSystem(new SeededRng(44));
    ramTest.reportCrime('ram_police_vehicle', { x: 500, y: 500, witnessed: true, worldTime: 10 });
    expect(ramTest.level).toBe(1);
    ramTest.reportCrime('ram_police_vehicle', { x: 500, y: 500, witnessed: true, worldTime: 20 });
    expect(ramTest.level).toBe(2);
    ramTest.reportCrime('ram_police_vehicle', { x: 500, y: 500, witnessed: true, worldTime: 30 });
    expect(ramTest.level).toBe(2);

    // Killing police / destroying cruisers escalates logically: 1st = 3★, sustained casualties = 4★, siege = 5★
    wanted.reportCrime('kill_police', { x: 500, y: 500, witnessed: true, worldTime: 100 });
    expect(wanted.level).toBe(3);
    wanted.reportCrime('kill_police', { x: 500, y: 500, witnessed: true, worldTime: 105 });
    expect(wanted.level).toBe(3);
    wanted.reportCrime('kill_police', { x: 500, y: 500, witnessed: true, worldTime: 110 });
    expect(wanted.level).toBe(4);
    wanted.reportCrime('destroy_police_vehicle', { x: 500, y: 500, witnessed: true, worldTime: 116 });
    wanted.reportCrime('destroy_police_vehicle', { x: 500, y: 500, witnessed: true, worldTime: 122 });
    expect(wanted.level).toBe(4);
    wanted.reportCrime('destroy_police_vehicle', { x: 500, y: 500, witnessed: true, worldTime: 128 });
    expect(wanted.level).toBe(5);
  });

  it('rejects unwitnessed crimes both at 0★ and while hiding out of police sight, and deduplicates rapid hits', () => {
    const wanted = new WantedSystem(new SeededRng(7));
    const res = wanted.reportCrime('car_theft', {
      x: 400,
      y: 400,
      witnessed: false,
      policeOnScene: false,
      worldTime: 5,
    });
    expect(res.accepted).toBe(false);
    expect(wanted.level).toBe(0);

    // Witnessed assault accepted once, then deduped within its 3.5s cooldown window
    const a1 = wanted.reportCrime('assault_civilian', {
      x: 400,
      y: 400,
      witnessed: true,
      policeOnScene: false,
      worldTime: 10,
    });
    const a2 = wanted.reportCrime('assault_civilian', {
      x: 400,
      y: 400,
      witnessed: true,
      policeOnScene: false,
      worldTime: 10.5,
    });
    expect(a1.accepted).toBe(true);
    expect(a2.accepted).toBe(false);
    expect(wanted.level).toBe(1);

    // While wanted at 1★ with no police visual contact, an unwitnessed crime is STILL ignored
    const hiddenKill = wanted.reportCrime('kill_civilian', {
      x: 900,
      y: 900,
      witnessed: false,
      policeOnScene: false,
      worldTime: 20,
    });
    expect(hiddenKill.accepted).toBe(false);
    expect(wanted.level).toBe(1);
  });

  it('enters realistic dispatching phase and spawns cruisers far away after dispatchDelaySec', () => {
    const wanted = new WantedSystem(new SeededRng(88));
    const hooks = makeHooks();
    const player = makePlayer({ x: 1000, y: 1000 });

    wanted.reportCrime('car_theft', {
      x: 1000,
      y: 1000,
      witnessed: true,
      policeOnScene: false,
      worldTime: 1,
    });
    expect(wanted.level).toBe(1);
    expect(wanted.phase).toBe('dispatching');
    expect(wanted.dispatchTimer).toBeGreaterThan(5.0);

    // Nothing spawns in the first 3 seconds (player has realistic time to drive off!)
    for (let i = 0; i < 30; i++) {
      wanted.update(0.1, player, [], [], hooks);
    }
    expect(hooks.onSpawnPoliceCruiser).not.toHaveBeenCalled();

    // After dispatch timer expires, cruiser spawns far along the perimeter ring (>= 720 wu)
    for (let i = 0; i < 55; i++) {
      wanted.update(0.1, player, [], [], hooks);
    }
    expect(hooks.onSpawnPoliceCruiser).toHaveBeenCalledTimes(1);
    const [sx, sy] = (hooks.onSpawnPoliceCruiser as ReturnType<typeof vi.fn>).mock.calls[0] as [
      number,
      number,
      number,
    ];
    expect(Math.hypot(sx - 1000, sy - 1000)).toBeGreaterThanOrEqual(700);
  });

  it('defines distinct star response profiles (1★ baton arrest, 3★ roadblocks, 4★–5★ armoured vans)', () => {
    const s1 = getStarResponseProfile(1);
    const s2 = getStarResponseProfile(2);
    const s3 = getStarResponseProfile(3);
    const s4 = getStarResponseProfile(4);
    const s5 = getStarResponseProfile(5);

    expect(s1.lethalForce).toBe(false);
    expect(s1.primaryWeapon).toBe('pipe');
    expect(s1.roadblocksEnabled).toBe(false);
    expect(s1.maxArmouredVans).toBe(0);
    expect(s1.dispatchDelaySec).toBeGreaterThanOrEqual(6);
    expect(s1.spawnMinDistWu).toBeGreaterThanOrEqual(720);

    expect(s2.lethalForce).toBe(true);
    expect(s2.primaryWeapon).toBe('pistol');
    expect(s2.roadblocksEnabled).toBe(false);

    expect(s3.roadblocksEnabled).toBe(true);
    expect(s3.pitManeuverEnabled).toBe(true);

    expect(s4.maxArmouredVans).toBe(1);
    expect(s5.maxArmouredVans).toBe(2);
    expect(s5.evadeSeconds).toBeGreaterThan(s3.evadeSeconds);
  });

  it('enforces real vision cone, building line-of-sight occlusion, and GTA V car-swap stealth', () => {
    const copFacingEast = { x: 1000, y: 1000, angle: 0, isVehicle: false };
    const baseOpts = {
      sightRangeWu: 340,
      inUnseenVehicle: false,
      recentlyFired: false,
      hasLineOfSight: () => true,
    };

    // Player in front of cop -> seen
    expect(canPoliceUnitSeePlayer(copFacingEast, 1220, 1000, baseOpts)).toBe(true);

    // Player behind cop outside close radius -> NOT seen
    expect(canPoliceUnitSeePlayer(copFacingEast, 820, 1000, baseOpts)).toBe(false);

    // Building blocks line of sight -> NOT seen even in front
    expect(
      canPoliceUnitSeePlayer(copFacingEast, 1220, 1000, {
        ...baseOpts,
        hasLineOfSight: () => false,
      })
    ).toBe(false);

    // Swapping to an unseen vehicle shrinks sight range by ~48%
    expect(
      canPoliceUnitSeePlayer(copFacingEast, 1220, 1000, {
        ...baseOpts,
        inUnseenVehicle: true,
      })
    ).toBe(false);
  });

  it('transitions pursuit -> searching -> evading behind cover, detects car-swap stealth, and clears all stars', () => {
    const wanted = new WantedSystem(new SeededRng(99));
    const hooks = makeHooks({ hasLineOfSight: () => false }); // building blocks cop!
    const cruiser = makePoliceCruiser({ x: 1180, y: 1000, angle: Math.PI });
    const player = makePlayer({ x: 1000, y: 1000, vehicleId: 10 });

    wanted.reportCrime('kill_police', {
      x: 1000,
      y: 1000,
      witnessed: true,
      policeOnScene: true,
      worldTime: 1,
      playerVehicleId: 10,
    });
    expect(wanted.level).toBe(3);
    expect(wanted.phase).toBe('pursuit');

    // Out of LOS past dispatch + search window -> enters active search
    for (let i = 0; i < 40; i++) {
      wanted.update(0.1, player, [cruiser], [], hooks);
    }
    expect(wanted.getSearchZone().active).toBe(true);
    expect(wanted.phase).toBe('searching');

    // Swap to unseen vehicle (id 42 !== seenVehicleId 10) -> triggers GTA V stealth & faster evading!
    player.vehicleId = 42;
    wanted.update(0.1, player, [cruiser], [], hooks);
    expect(wanted.vehicleHiddenFromPolice).toBe(true);
    expect(wanted.phase).toBe('evading');

    // Complete evasion clears ALL 3 stars at once (not tediously 3->2->1)
    for (let i = 0; i < 280; i++) {
      if (wanted.level === 0) break;
      wanted.update(0.1, player, [cruiser], [], hooks);
    }
    expect(wanted.level).toBe(0);
    expect(wanted.phase).toBe('clear');
    expect(hooks.onHeatCleared).toHaveBeenCalledTimes(1);
  });

  it('supports non-lethal 1-star arrest progress when cornered and resets when player sprints away', () => {
    const wanted = new WantedSystem(new SeededRng(55));
    const hooks = makeHooks();
    const cop = makeOfficer({ x: 1025, y: 1000 });
    const player = makePlayer({ hp: 100, vx: 0, vy: 0 });

    wanted.setLevel(1);
    wanted.update(0.9, player, [], [cop], hooks);
    expect(wanted.arrestProgress).toBeGreaterThan(0.4);
    expect(hooks.onPlayerBusted).not.toHaveBeenCalled();

    // Standing still another 1.0s completes the 1★ arrest (BUSTED even at full HP!)
    wanted.update(1.0, player, [], [cop], hooks);
    expect(hooks.onPlayerBusted).toHaveBeenCalledTimes(1);
  });

  it('spawns armoured tactical vans at 4-5 stars after dispatch delay and computes lead-intercept vs search steering', () => {
    const wanted = new WantedSystem(new SeededRng(101));
    const hooks = makeHooks();
    wanted.setLevel(4);
    const player = makePlayer({ x: 1000, y: 1000, vx: 180, vy: 0 });

    // Pre-fill 3 cruisers so next spawn slot deploys the 4★ armoured van
    const existingCruisers = [
      makePoliceCruiser({ id: 1, x: 1100, y: 1000 }),
      makePoliceCruiser({ id: 2, x: 1150, y: 1020 }),
      makePoliceCruiser({ id: 3, x: 1200, y: 980 }),
    ];

    // Advance past 4★ dispatch delay & officer deploy stagger
    for (let i = 0; i < 75; i++) {
      wanted.update(0.1, player, existingCruisers, [], hooks);
    }
    expect(hooks.onSpawnArmouredVan).toHaveBeenCalledTimes(1);
    expect(hooks.onSpawnPoliceOfficer).toHaveBeenCalledWith(
      expect.any(Number),
      expect.any(Number),
      'shotgun',
      92
    );

    // Steering target leads ahead of fast player at 3★+ (PIT intercept)
    const steer = { targetX: 0, targetY: 0, speedMul: 0, isIntercept: false };
    computePoliceVehicleSteeringTarget(2, 700, 1000, 1000, 1000, 180, 0, 3, 10, null, steer);
    expect(steer.isIntercept).toBe(true);
    expect(steer.targetX).toBeGreaterThan(1050);

    // During active search when already close to LKP, cruiser orbits perimeter instead of sitting on dead center
    computePoliceVehicleSteeringTarget(
      2,
      860,
      1000,
      1000,
      1000,
      0,
      0,
      3,
      10,
      { x: 1000, y: 1000, radius: 300, active: true },
      steer
    );
    expect(steer.isIntercept).toBe(false);
    expect(Math.hypot(steer.targetX - 1000, steer.targetY - 1000)).toBeGreaterThan(100);

    // Far-away responding cruiser drives straight toward the LKP crime scene first
    computePoliceVehicleSteeringTarget(
      2,
      100,
      1000,
      1000,
      1000,
      0,
      0,
      1,
      10,
      { x: 1000, y: 1000, radius: 220, active: true },
      steer
    );
    expect(steer.targetX).toBe(1000);
    expect(steer.targetY).toBe(1000);

    // Pure escalation & evade rate helpers
    const capCheck = evaluateCrimeEscalation(2, 45, 'gunfire_public');
    expect(capCheck.nextLevel).toBe(2);
    expect(capCheck.escalated).toBe(false);
    expect(computeEvadeCooldownRate(true, 10, true)).toBeGreaterThan(1.7);
  });
});
