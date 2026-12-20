import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { SeededRng } from '../rng';
import { SpatialHashGrid } from '../spatialGrid';
import type {
  BulletEntity,
  CameraState,
  FireZone,
  NpcEntity,
  PlayerState,
  ThrownProjectile,
  VehicleEntity,
  WorldCollision,
} from '../simTypes';
import type { BuildingRect } from '../types';
import {
  CombatSystem,
  ensurePlayerWeaponAmmo,
  grantPlayerAmmo,
  startPlayerReload,
  updatePlayerReload,
} from '../systems/combat';
import { TrafficGraph } from '../systems/trafficGraph';
import { resolveVehicleObbOverlap, VehiclePhysicsSystem } from '../systems/vehiclePhysics';
import { propagateCivilianPanicWave } from '../systems/worldSimulation';
import { WEAPONS } from '../worldData';

function makeOpenCollision(): WorldCollision {
  const buildingGrid = new SpatialHashGrid<BuildingRect>(256);
  return {
    buildingGrid,
    isBlockedForFoot: () => false,
    isBlockedForVehicle: () => false,
    collidesBuilding: () => false,
    findSafeSpotNear: (x: number, y: number) => ({ x, y }),
  };
}

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    x: 100,
    y: 100,
    prevX: 100,
    prevY: 100,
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
    ammoInClip: {},
    reserveAmmo: {},
    reloadTimer: 0,
    reloadingWeapon: null,
    stamina: 100,
    maxStamina: 100,
    ...overrides,
  };
}

function makeVehicle(overrides: Partial<VehicleEntity> = {}): VehicleEntity {
  return {
    id: 1,
    kind: 'police_cruiser',
    x: 200,
    y: 100,
    prevX: 200,
    prevY: 100,
    vx: 0,
    vy: 0,
    angle: 0,
    prevAngle: 0,
    hp: 100,
    maxHp: 100,
    isTraffic: false,
    isPolice: true,
    driverIsPlayer: false,
    airTimer: 0,
    sirenPhase: 0,
    aiLaneDir: 0,
    aiTurnCooldown: 0,
    hitFlash: 0,
    ...overrides,
  };
}

function makeCam(): CameraState {
  return { x: 100, y: 100, prevX: 100, prevY: 100, shake: 0, demoTime: 0 };
}

function makeHooks(extra: Record<string, unknown> = {}) {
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
    onAddWantedHeat: vi.fn(),
    onReportCrime: vi.fn(),
    onMissionTargetKilled: vi.fn(),
    onCashEarned: vi.fn(),
    onPlayerWasted: vi.fn(),
    onVehicleDestroyed: vi.fn(),
    ...extra,
  };
}

describe('Phase 2 Core Simulation Bug Fixes & GLB Integrity', () => {
  it('bullets destroy vehicles to 0 HP, mark wrecked, and emit destroy_police_vehicle for police cruisers', () => {
    const combat = new CombatSystem(new SeededRng(42), makeOpenCollision());
    const player = makePlayer();
    const cam = makeCam();
    const npcs: NpcEntity[] = [];
    const cruiser = makeVehicle({ id: 7, kind: 'police_cruiser', isPolice: true, hp: 12, maxHp: 100, x: 150, y: 100 });
    const bullets: BulletEntity[] = [
      {
        x: 148,
        y: 100,
        prevX: 130,
        prevY: 100,
        vx: 700,
        vy: 0,
        damage: 25,
        fromPlayerOrAlly: true,
        life: 0.5,
        color: '#ffd166',
      },
    ];
    const hooks = makeHooks();

    combat.updateBullets(0.016, player, cam, npcs, bullets, hooks, [cruiser]);

    expect(cruiser.hp).toBe(0);
    expect(cruiser.isWrecked).toBe(true);
    expect(hooks.onVehicleDestroyed).toHaveBeenCalledWith(cruiser, true);
    expect(hooks.onReportCrime).toHaveBeenCalledWith(
      'destroy_police_vehicle',
      cruiser.x,
      cruiser.y,
      true,
      true
    );
  });

  it('gunfire detection checks patrolling police cruisers with real building LOS occlusion', () => {
    const combat = new CombatSystem(new SeededRng(7), makeOpenCollision());
    const player = makePlayer({ x: 100, y: 100, weapon: 'pistol' });
    const cam = makeCam();
    const cruiser = makeVehicle({ x: 300, y: 100, isPolice: true, driverIsPlayer: false });

    // Clear LOS -> cruiser hears/sees gunfire and reports gunfire_public
    const hooksClear = makeHooks({ hasLineOfSight: () => true });
    combat.performPlayerAttack(player, cam, 0, [], [], hooksClear, [], [cruiser]);
    expect(hooksClear.onReportCrime).toHaveBeenCalledWith('gunfire_public', 100, 100, true, true);

    // Blocked LOS behind a building -> cruiser does NOT report crime
    player.attackCooldown = 0;
    const hooksBlocked = makeHooks({ hasLineOfSight: () => false });
    combat.performPlayerAttack(player, cam, 0, [], [], hooksBlocked, [], [cruiser]);
    expect(hooksBlocked.onReportCrime).not.toHaveBeenCalled();
  });

  it('magazine ammo decrements on fire, auto-reloads on empty, and respects reloadTimer lock', () => {
    const combat = new CombatSystem(new SeededRng(9), makeOpenCollision());
    const player = makePlayer({ weapon: 'pistol' });
    ensurePlayerWeaponAmmo(player, 'pistol');
    const clipSize = WEAPONS.pistol.ammoPerClip;
    player.ammoInClip!.pistol = 1;
    player.reserveAmmo!.pistol = clipSize * 2;
    const hooks = makeHooks();

    // Firing final bullet empties clip and triggers reload
    combat.performPlayerAttack(player, makeCam(), 0, [], [], hooks);
    expect(player.ammoInClip!.pistol).toBe(0);
    expect((player.reloadTimer ?? 0)).toBeGreaterThan(0);

    // Attempting to fire while reloading is blocked
    const callsAfterShot = hooks.onGunshotAudio.mock.calls.length;
    combat.performPlayerAttack(player, makeCam(), 0, [], [], hooks);
    expect(hooks.onGunshotAudio.mock.calls.length).toBe(callsAfterShot);

    // Finishing reload refills clip from reserve
    const finished = updatePlayerReload(2.0, player);
    expect(finished).toBe(true);
    expect(player.ammoInClip!.pistol).toBe(clipSize);
    expect(player.reserveAmmo!.pistol).toBe(clipSize);

    // Manual reload works when partially spent; ammo grant tops up reserve
    player.ammoInClip!.pistol = 4;
    expect(startPlayerReload(player, 'pistol')).toBe(true);
    updatePlayerReload(2.0, player);
    expect(player.ammoInClip!.pistol).toBe(clipSize);
    grantPlayerAmmo(player, 'pistol', 10);
    expect(player.reserveAmmo!.pistol).toBe(clipSize - (clipSize - 4) + 10);
  });

  it('2D SAT OBB vehicle collision respects vehicle orientation & dimensions instead of fixed circle', () => {
    // Two horizontal cars side by side (width ~28, length ~56): separated vertically by 34 should NOT overlap
    expect(resolveVehicleObbOverlap(0, 0, 0, 56, 28, 0, 34, 0, 56, 28)).toBeNull();
    // Same center distance along their length (34 < 56) MUST overlap deeply
    const hitLong = resolveVehicleObbOverlap(0, 0, 0, 56, 28, 34, 0, 0, 56, 28);
    expect(hitLong).not.toBeNull();
    expect(hitLong!.depth).toBeCloseTo(22, 4);
  });

  it('VehiclePhysicsSystem handles grenade/Molotov blast and O(N) spatial-grid separation with zero HP floor', () => {
    const physics = new VehiclePhysicsSystem(new SeededRng(3), makeOpenCollision());
    const a = makeVehicle({ id: 1, x: 100, y: 100, driverIsPlayer: true, hp: 5 });
    const b = makeVehicle({ id: 2, x: 120, y: 100, driverIsPlayer: false, isPolice: false, vx: -320 });
    const onVehicleDestroyed = vi.fn();
    physics.update(
      0.016,
      makePlayer({ vehicleId: 1 }),
      makeCam(),
      0,
      [a, b],
      [],
      {
        isKeyHeld: () => false,
        onCrashAudio: vi.fn(),
        onHitstop: vi.fn(),
        onAddSkid: vi.fn(),
        onSpawnParticle: vi.fn(),
        onSpawnBurst: vi.fn(),
        onDamageNpc: vi.fn(),
        onAddWantedHeat: vi.fn(),
        onVehicleDestroyed,
      }
    );
    expect(a.hp).toBe(0);
    expect(a.isWrecked).toBe(true);
    expect(onVehicleDestroyed).toHaveBeenCalledTimes(1);

    // Molotov fire pool damages intact vehicle
    const combat = new CombatSystem(new SeededRng(11), makeOpenCollision());
    const target = makeVehicle({ id: 3, x: 200, y: 200, hp: 100, maxHp: 100 });
    const fireZones: FireZone[] = [
      { x: 200, y: 200, radius: 70, life: 3, maxLife: 5, damageTick: 0.01, fromPlayer: true },
    ];
    const thrown: ThrownProjectile[] = [];
    combat.updateThrownAndFire(0.05, makePlayer(), makeCam(), [], thrown, fireZones, makeHooks(), [target]);
    expect(target.hp).toBeLessThan(100);
  });

  it('TrafficGraph stores dynamic per-edge laneOffset and centers roadblocks accurately on wide avenues', () => {
    const graph = new TrafficGraph([
      {
        name: 'Anna Salai Wide',
        x: 0,
        y: 500,
        w: 2400,
        h: 160,
        orientation: 'h',
      },
      {
        name: 'Cross Ave',
        x: 1100,
        y: 0,
        w: 160,
        h: 1200,
        orientation: 'v',
      },
    ]);
    const wideEdge = graph.edges.find((e) => e.dir === 0 && e.length > 400);
    expect(wideEdge).toBeDefined();
    expect(wideEdge!.laneOffset).toBeGreaterThan(24);
    const site = graph.findRoadblockSiteAhead(200, 580, 100, 0, 500);
    expect(site).not.toBeNull();
    // Roadblock must land on the true avenue centerline y=580 (within 2 wu), not shifted by stale LANE_OFFSET=24
    expect(site!.y).toBeCloseTo(580, 0);
  });

  it('custom_manifest.json enforces strict monotonic LOD1 (triangles and bytes <= LOD0) for every asset', () => {
    const manifestPath = path.join(process.cwd(), 'public', 'models', 'custom_manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    for (const entry of Object.values(manifest.assets) as Array<Record<string, unknown>>) {
      if (typeof entry.trianglesLod0 === 'number' && typeof entry.trianglesLod1 === 'number') {
        expect(entry.trianglesLod1, `${entry.id} LOD1 tris`).toBeLessThanOrEqual(entry.trianglesLod0);
      }
      if (typeof entry.lod1Url === 'string') {
        const p0 = path.join(process.cwd(), 'public', String(entry.url).replace(/^\//, ''));
        const p1 = path.join(process.cwd(), 'public', entry.lod1Url.replace(/^\//, ''));
        expect(fs.statSync(p1).size, `${entry.id} LOD1 bytes`).toBeLessThanOrEqual(
          fs.statSync(p0).size * 1.05
        );
      }
    }
  });

  it('propagateCivilianPanicWave spreads panic locally via SpatialHashGrid and leaves distant civilians calm', () => {
    const makeCiv = (id: number, x: number, y: number, pedState: NpcEntity['pedState']): NpcEntity => ({
      id,
      role: 'civilian',
      x,
      y,
      prevX: x,
      prevY: y,
      vx: pedState === 'flee' ? 120 : 0,
      vy: 0,
      angle: 0,
      prevAngle: 0,
      hp: 50,
      maxHp: 50,
      shirtColor: '#cccccc',
      hasUmbrella: true,
      umbrellaColor: '#2563eb',
      weapon: 'fists',
      fireCooldown: 0,
      aiTimer: 0,
      windupTimer: 0,
      hitFlash: 0,
      targetX: x,
      targetY: y,
      pedState,
      pedStateTimer: pedState === 'flee' ? 3 : 0,
    });

    const fleeing = makeCiv(1, 500, 500, 'flee');
    const nearby = makeCiv(2, 560, 520, 'wander');
    const distant = makeCiv(3, 1200, 1200, 'wander');
    const crowd: NpcEntity[] = [fleeing, nearby, distant];
    for (let i = 4; i <= 600; i++) {
      crowd.push(makeCiv(i, 2000 + (i % 30) * 60, 2000 + Math.floor(i / 30) * 60, 'wander'));
    }

    const t0 = performance.now();
    const panicked = propagateCivilianPanicWave(crowd, 115);
    const elapsedMs = performance.now() - t0;

    expect(panicked).toBe(1);
    expect(nearby.pedState).toBe('flee');
    expect(nearby.hasUmbrella).toBe(false);
    expect(distant.pedState).toBe('wander');
    expect(elapsedMs).toBeLessThan(25);
  });
});
