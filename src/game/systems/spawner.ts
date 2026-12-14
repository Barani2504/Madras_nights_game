import { EntityPool } from '../pool';
import { SeededRng } from '../rng';
import {
  CameraState,
  NpcEntity,
  SpikeStripEntity,
  TacticalRole,
  VehicleEntity,
  WorldCollision,
} from '../simTypes';
import { EnemyArchetype, ObjectiveData, VehicleKind, WeaponId } from '../types';
import {
  BAY_EAST_X,
  INITIAL_PARKED_VEHICLES,
  ROADS,
  SEA_START_Y,
  VEHICLE_SPECS,
} from '../worldData';
import { NavGrid } from './navGrid';
import { TrafficGraph } from './trafficGraph';

const TRAFFIC_POOL_KINDS: readonly VehicleKind[] = [
  'auto_rickshaw',
  'auto_rickshaw',
  'taxi',
  'taxi',
  'rusty_sedan',
  'rusty_sedan',
  'rusty_sedan',
  'scooter',
  'scooter',
  'sports_coupe',
  'armoured_van',
  'gold_truck',
];

const UMBRELLA_COLORS = ['#ff2e88', '#00e5ff', '#ffd166', '#ff9e3d', '#a855f7', '#38bdf8'] as const;
const SHIRT_COLORS = [
  '#d8d3c6',
  '#4f788f',
  '#c97b42',
  '#2e7a6d',
  '#a84852',
  '#667d54',
  '#b8964c',
  '#575b78',
] as const;
const TACTICAL_ROLES: readonly TacticalRole[] = ['assault', 'flank_left', 'flank_right', 'cover'];

export const MAX_AMBIENT_TRAFFIC = 18;
export const MAX_AMBIENT_PEDESTRIANS = 26;

function createBlankVehicle(): VehicleEntity {
  return {
    id: 0,
    kind: 'rusty_sedan',
    x: 0,
    y: 0,
    prevX: 0,
    prevY: 0,
    vx: 0,
    vy: 0,
    angle: 0,
    prevAngle: 0,
    hp: 100,
    maxHp: 100,
    isTraffic: false,
    isPolice: false,
    isMissionVehicle: false,
    isRoadblock: false,
    driverIsPlayer: false,
    airTimer: 0,
    sirenPhase: 0,
    aiLaneDir: 0,
    aiTurnCooldown: 0,
    laneEdgeId: undefined,
    laneProgress: undefined,
    hornCooldown: 0,
    tiresPopped: false,
    turboTuned: false,
    hitFlash: 0,
    steerAngle: 0,
    handbrakeActive: false,
    wheelSlip: 0,
    burnoutSpin: 1,
    poppedWobblePhase: 0,
  };
}

function createBlankNpc(): NpcEntity {
  return {
    id: 0,
    x: 0,
    y: 0,
    prevX: 0,
    prevY: 0,
    vx: 0,
    vy: 0,
    angle: 0,
    prevAngle: 0,
    hp: 30,
    maxHp: 30,
    role: 'civilian',
    spriteVariant: 'civilian_a',
    name: undefined,
    shirtColor: '#94a3b8',
    hasUmbrella: false,
    umbrellaColor: '#00e5ff',
    umbrellaIndex: 0,
    weapon: 'fists',
    fireCooldown: 1,
    aiTimer: 0,
    windupTimer: 0,
    hitFlash: 0,
    shootAnimTimer: 0,
    walkCycle: 0,
    targetX: 0,
    targetY: 0,
    isMissionTarget: false,
    pedState: 'wander',
    pedStateTimer: 0,
    callReported: false,
    path: undefined,
    pathIdx: 0,
    pathCooldown: 0,
    tacticalRole: 'assault',
    inCover: false,
    archetype: undefined,
    bossPhase: undefined,
    bossMolotovCooldown: 0,
    sniperCharge: 0,
    isStealthGuard: false,
    visionRange: undefined,
    visionHalfAngle: undefined,
    alertLevel: 0,
    patrolPoints: undefined,
    patrolIdx: 0,
    isVip: false,
    isFollowTarget: false,
    followWaypoints: undefined,
    followIdx: 0,
  };
}

export class SpawnerSystem {
  private nextEntityId = 1;
  private trafficSpawnTimer = 0;
  public readonly vehiclePool = new EntityPool<VehicleEntity>(createBlankVehicle, 64);
  public readonly npcPool = new EntityPool<NpcEntity>(createBlankNpc, 96);

  constructor(
    private readonly rng: SeededRng,
    private readonly collision: WorldCollision,
    private readonly trafficGraph?: TrafficGraph,
    private readonly navGrid?: NavGrid
  ) {}

  public allocateId(): number {
    return this.nextEntityId++;
  }

  public releaseVehicle(v: VehicleEntity): void {
    v.driverIsPlayer = false;
    v.isMissionVehicle = false;
    v.isRoadblock = false;
    v.laneEdgeId = undefined;
    v.laneProgress = undefined;
    v.tiresPopped = false;
    v.turboTuned = false;
    v.doorOpenTimer = 0;
    v.laneOffset = 0;
    v.targetLaneOffset = 0;
    v.overtakeTimer = 0;
    v.busStopTimer = 0;
    v.jamTimer = 0;
    v.responderKind = undefined;
    v.responderTargetX = undefined;
    v.responderTargetY = undefined;
    v.responderDwellTimer = 0;
    v.steerAngle = 0;
    v.handbrakeActive = false;
    v.wheelSlip = 0;
    v.burnoutSpin = 1;
    v.poppedWobblePhase = 0;
    this.vehiclePool.release(v);
  }

  public releaseNpc(n: NpcEntity): void {
    n.path = undefined;
    n.pathIdx = 0;
    n.isMissionTarget = false;
    n.name = undefined;
    n.archetype = undefined;
    n.bossPhase = undefined;
    n.bossMolotovCooldown = 0;
    n.sniperCharge = 0;
    n.isStealthGuard = false;
    n.alertLevel = 0;
    n.patrolPoints = undefined;
    n.patrolIdx = 0;
    n.isVip = false;
    n.isFollowTarget = false;
    n.followWaypoints = undefined;
    n.followIdx = 0;
    n.scheduleHomeX = undefined;
    n.scheduleHomeY = undefined;
    n.socialActivity = 'none';
    n.aiLod = 0;
    n.isRoadObstacle = false;
    this.npcPool.release(n);
  }

  public seedInitialVehicles(vehicles: VehicleEntity[]): void {
    for (const v of vehicles) this.releaseVehicle(v);
    vehicles.length = 0;
    for (const v of INITIAL_PARKED_VEHICLES) {
      this.spawnVehicle(vehicles, v.kind, v.x, v.y, v.angle, false);
    }
  }

  public spawnVehicle(
    vehicles: VehicleEntity[],
    kind: VehicleKind,
    x: number,
    y: number,
    angle: number,
    isTraffic: boolean,
    isMissionVehicle = false
  ): VehicleEntity {
    const spec = VEHICLE_SPECS[kind];
    const safe = spec.isBoat ? { x, y } : this.collision.findSafeSpotNear(x, y);
    const ent = this.vehiclePool.acquire();
    ent.id = this.allocateId();
    ent.kind = kind;
    ent.x = safe.x;
    ent.y = safe.y;
    ent.prevX = safe.x;
    ent.prevY = safe.y;
    ent.vx = 0;
    ent.vy = 0;
    ent.angle = angle;
    ent.prevAngle = angle;
    ent.hp = spec.maxHp;
    ent.maxHp = spec.maxHp;
    ent.isTraffic = isTraffic;
    ent.isPolice = kind === 'police_cruiser';
    ent.isMissionVehicle = isMissionVehicle;
    ent.isRoadblock = false;
    ent.driverIsPlayer = false;
    ent.airTimer = 0;
    ent.sirenPhase = this.rng.range(0, 6);
    ent.aiLaneDir = this.rng.int(0, 3);
    ent.aiTurnCooldown = this.rng.range(1, 3);
    ent.laneEdgeId = undefined;
    ent.laneProgress = undefined;
    ent.hornCooldown = this.rng.range(2.5, 6);
    ent.tiresPopped = false;
    ent.turboTuned = false;
    ent.hitFlash = 0;
    ent.steerAngle = 0;
    ent.handbrakeActive = false;
    ent.wheelSlip = 0;
    ent.burnoutSpin = 1;
    ent.poppedWobblePhase = 0;
    vehicles.push(ent);
    return ent;
  }

  public ensureNearbyVehicle(
    vehicles: VehicleEntity[],
    x: number,
    y: number,
    kind: VehicleKind
  ): VehicleEntity {
    const existing = vehicles.find(
      (v) => !v.driverIsPlayer && Math.hypot(v.x - x, v.y - y) < 160 && v.kind === kind
    );
    if (existing) return existing;
    return this.spawnVehicle(vehicles, kind, x, y, 0, false, true);
  }

  public spawnMissionEnemies(
    npcs: NpcEntity[],
    cx: number,
    cy: number,
    count: number,
    group: NonNullable<ObjectiveData['enemyGroup']>
  ): void {
    for (let i = 0; i < count; i++) {
      const isRathnavel = group === 'boss_rathnavel' && i === 0;
      const isCaptain = group === 'boss_captain' && i === 0;
      const isBoss = isRathnavel || isCaptain;

      let archetype: EnemyArchetype = 'grunt';
      if (isRathnavel) archetype = 'boss_rathnavel';
      else if (isCaptain) archetype = 'boss_captain';
      else if (group === 'rathnavel_guards' || group === 'boss_rathnavel' || group === 'boss_captain') {
        archetype = i % 4 === 1 ? 'sniper' : i % 4 === 2 ? 'bruiser' : i % 4 === 3 ? 'enforcer' : 'grunt';
      } else if (group === 'zafar_gang') {
        archetype = i % 3 === 1 ? 'bruiser' : i % 3 === 2 ? 'enforcer' : 'grunt';
      } else if (group === 'police') {
        archetype = i % 3 === 1 ? 'enforcer' : 'grunt';
      } else {
        archetype = i % 3 === 0 ? 'bruiser' : 'grunt';
      }

      const angle = (i / Math.max(1, count)) * Math.PI * 2;
      const dist = isBoss ? 125 : archetype === 'sniper' ? 230 : this.rng.range(95, 185);
      const pos = this.collision.findSafeSpotNear(
        cx + Math.cos(angle) * dist,
        cy + Math.sin(angle) * dist
      );
      const shirtColor = isBoss
        ? '#ffd166'
        : group === 'police'
          ? '#38bdf8'
          : group === 'zafar_gang'
            ? '#f97316'
            : group === 'rathnavel_guards' || group === 'boss_captain' || group === 'boss_rathnavel'
              ? '#e11d48'
              : '#a855f7';

      const weapon: WeaponId = isRathnavel
        ? 'smg'
        : isCaptain
          ? 'shotgun'
          : archetype === 'bruiser'
            ? group === 'loan_sharks'
              ? 'pipe'
              : 'shotgun'
            : archetype === 'enforcer'
              ? 'smg'
              : 'pistol';

      const hp = isRathnavel
        ? 460
        : isCaptain
          ? 310
          : archetype === 'bruiser'
            ? 110
            : archetype === 'enforcer'
              ? 88
              : archetype === 'sniper'
                ? 54
                : group === 'rathnavel_guards'
                  ? 72
                  : 56;

      const spriteVariant = isBoss
        ? 'boss_rathnavel'
        : group === 'police'
          ? 'police'
          : group === 'zafar_gang'
            ? 'enemy_zafar'
            : group === 'rathnavel_guards' || group === 'boss_captain' || group === 'boss_rathnavel'
              ? 'enemy_guard'
              : 'enemy_shark';

      const initialAngle = this.rng.range(0, Math.PI * 2);
      const ent = this.npcPool.acquire();
      ent.id = this.allocateId();
      ent.x = pos.x;
      ent.y = pos.y;
      ent.prevX = pos.x;
      ent.prevY = pos.y;
      ent.vx = 0;
      ent.vy = 0;
      ent.angle = initialAngle;
      ent.prevAngle = initialAngle;
      ent.hp = hp;
      ent.maxHp = hp;
      ent.role = isBoss ? 'boss' : 'enemy';
      ent.spriteVariant = spriteVariant;
      ent.name = isRathnavel
        ? 'SELVAM RATHNAVEL "THE MAHARAJA"'
        : isCaptain
          ? 'PORT CAPTAIN VARMA'
          : undefined;
      ent.shirtColor = shirtColor;
      ent.hasUmbrella = false;
      ent.umbrellaColor = '#000';
      ent.umbrellaIndex = 0;
      ent.weapon = weapon;
      ent.fireCooldown = this.rng.range(0.6, 1.2);
      ent.aiTimer = this.rng.range(0, 0.3);
      ent.windupTimer = 0;
      ent.hitFlash = 0;
      ent.shootAnimTimer = 0;
      ent.walkCycle = 0;
      ent.targetX = pos.x;
      ent.targetY = pos.y;
      ent.isMissionTarget = true;
      ent.pedState = undefined;
      ent.pedStateTimer = 0;
      ent.callReported = false;
      ent.path = undefined;
      ent.pathIdx = 0;
      ent.pathCooldown = this.rng.range(0.1, 0.5);
      ent.tacticalRole = isBoss
        ? 'assault'
        : archetype === 'sniper'
          ? 'cover'
          : TACTICAL_ROLES[i % TACTICAL_ROLES.length];
      ent.inCover = false;
      ent.archetype = archetype;
      ent.bossPhase = isBoss ? 1 : undefined;
      ent.bossMolotovCooldown = isRathnavel ? 3.5 : 0;
      ent.sniperCharge = 0;
      ent.isStealthGuard = false;
      ent.alertLevel = 0;
      ent.patrolPoints = undefined;
      ent.isVip = false;
      ent.isFollowTarget = false;
      npcs.push(ent);
    }
  }

  public spawnStealthGuards(npcs: NpcEntity[], cx: number, cy: number, count: number): NpcEntity[] {
    const spawned: NpcEntity[] = [];
    for (let i = 0; i < count; i++) {
      const a = (i / Math.max(1, count)) * Math.PI * 2 + 0.35;
      const dist = 110 + (i % 2) * 58;
      const p1 = this.collision.findSafeSpotNear(cx + Math.cos(a) * dist, cy + Math.sin(a) * dist);
      const p2 = this.collision.findSafeSpotNear(
        cx + Math.cos(a + 0.9) * dist,
        cy + Math.sin(a + 0.9) * dist
      );
      const ent = this.npcPool.acquire();
      ent.id = this.allocateId();
      ent.x = p1.x;
      ent.y = p1.y;
      ent.prevX = p1.x;
      ent.prevY = p1.y;
      ent.vx = 0;
      ent.vy = 0;
      ent.angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
      ent.prevAngle = ent.angle;
      ent.hp = 60;
      ent.maxHp = 60;
      ent.role = 'enemy';
      ent.spriteVariant = 'enemy_guard';
      ent.name = 'Security Patrol';
      ent.shirtColor = '#e11d48';
      ent.hasUmbrella = false;
      ent.umbrellaColor = '#000';
      ent.umbrellaIndex = 0;
      ent.weapon = 'pistol';
      ent.fireCooldown = 0.8;
      ent.aiTimer = 0.2;
      ent.windupTimer = 0;
      ent.hitFlash = 0;
      ent.shootAnimTimer = 0;
      ent.walkCycle = 0;
      ent.targetX = p2.x;
      ent.targetY = p2.y;
      ent.isMissionTarget = false;
      ent.archetype = 'grunt';
      ent.isStealthGuard = true;
      ent.visionRange = 215;
      ent.visionHalfAngle = 0.54;
      ent.alertLevel = 0;
      ent.patrolPoints = [p1, p2];
      ent.patrolIdx = 1;
      ent.isVip = false;
      ent.isFollowTarget = false;
      npcs.push(ent);
      spawned.push(ent);
    }
    return spawned;
  }

  public spawnVip(npcs: NpcEntity[], x: number, y: number, name: string): NpcEntity {
    const pos = this.collision.findSafeSpotNear(x, y);
    const ent = this.npcPool.acquire();
    ent.id = this.allocateId();
    ent.x = pos.x;
    ent.y = pos.y;
    ent.prevX = pos.x;
    ent.prevY = pos.y;
    ent.vx = 0;
    ent.vy = 0;
    ent.angle = 0;
    ent.prevAngle = 0;
    ent.hp = 160;
    ent.maxHp = 160;
    ent.role = 'ally';
    ent.spriteVariant = 'ally';
    ent.name = name;
    ent.shirtColor = '#00e5ff';
    ent.hasUmbrella = false;
    ent.umbrellaColor = '#00e5ff';
    ent.umbrellaIndex = 1;
    ent.weapon = 'fists';
    ent.fireCooldown = 1;
    ent.aiTimer = 0.1;
    ent.windupTimer = 0;
    ent.hitFlash = 0;
    ent.shootAnimTimer = 0;
    ent.walkCycle = 0;
    ent.targetX = pos.x;
    ent.targetY = pos.y;
    ent.isMissionTarget = false;
    ent.isVip = true;
    ent.isStealthGuard = false;
    ent.isFollowTarget = false;
    npcs.push(ent);
    return ent;
  }

  public spawnFollowTarget(
    npcs: NpcEntity[],
    startX: number,
    startY: number,
    waypoints: Array<{ x: number; y: number }>,
    name: string
  ): NpcEntity {
    const pos = this.collision.findSafeSpotNear(startX, startY);
    const ent = this.npcPool.acquire();
    ent.id = this.allocateId();
    ent.x = pos.x;
    ent.y = pos.y;
    ent.prevX = pos.x;
    ent.prevY = pos.y;
    ent.vx = 0;
    ent.vy = 0;
    ent.angle = 0;
    ent.prevAngle = 0;
    ent.hp = 240;
    ent.maxHp = 240;
    ent.role = 'ally';
    ent.spriteVariant = 'police';
    ent.name = name;
    ent.shirtColor = '#ff2e88';
    ent.hasUmbrella = false;
    ent.umbrellaColor = '#ff2e88';
    ent.umbrellaIndex = 0;
    ent.weapon = 'fists';
    ent.fireCooldown = 1;
    ent.aiTimer = 0.1;
    ent.windupTimer = 0;
    ent.hitFlash = 0;
    ent.shootAnimTimer = 0;
    ent.walkCycle = 0;
    ent.targetX = waypoints[0]?.x ?? pos.x;
    ent.targetY = waypoints[0]?.y ?? pos.y;
    ent.isMissionTarget = false;
    ent.isVip = false;
    ent.isStealthGuard = false;
    ent.isFollowTarget = true;
    ent.followWaypoints = waypoints.length > 0 ? waypoints : [{ x: pos.x + 200, y: pos.y }];
    ent.followIdx = 0;
    npcs.push(ent);
    return ent;
  }

  public spawnMissionAllies(npcs: NpcEntity[], cx: number, cy: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const a = (i / Math.max(1, count)) * Math.PI * 2;
      const pos = this.collision.findSafeSpotNear(cx + Math.cos(a) * 65, cy + Math.sin(a) * 65);
      const ent = this.npcPool.acquire();
      ent.id = this.allocateId();
      ent.x = pos.x;
      ent.y = pos.y;
      ent.prevX = pos.x;
      ent.prevY = pos.y;
      ent.vx = 0;
      ent.vy = 0;
      ent.angle = 0;
      ent.prevAngle = 0;
      ent.hp = 140;
      ent.maxHp = 140;
      ent.role = 'ally';
      ent.spriteVariant = 'ally';
      ent.name = undefined;
      ent.shirtColor = '#10b981';
      ent.hasUmbrella = false;
      ent.umbrellaColor = '#000';
      ent.umbrellaIndex = 0;
      ent.weapon = 'pistol';
      ent.fireCooldown = 0.4;
      ent.aiTimer = 0.1;
      ent.windupTimer = 0;
      ent.hitFlash = 0;
      ent.shootAnimTimer = 0;
      ent.walkCycle = 0;
      ent.targetX = pos.x;
      ent.targetY = pos.y;
      ent.isMissionTarget = false;
      ent.pedState = undefined;
      ent.path = undefined;
      ent.pathIdx = 0;
      ent.pathCooldown = 0;
      ent.tacticalRole = 'assault';
      ent.inCover = false;
      npcs.push(ent);
    }
  }

  public spawnPoliceOfficer(
    npcs: NpcEntity[],
    x: number,
    y: number,
    targetX: number,
    targetY: number,
    tacticalRole?: TacticalRole,
    weapon: WeaponId = 'pistol',
    hp = 58
  ): NpcEntity {
    const pos = this.collision.findSafeSpotNear(x, y);
    const officer = this.npcPool.acquire();
    officer.id = this.allocateId();
    officer.x = pos.x;
    officer.y = pos.y;
    officer.prevX = pos.x;
    officer.prevY = pos.y;
    officer.vx = 0;
    officer.vy = 0;
    officer.angle = 0;
    officer.prevAngle = 0;
    officer.hp = hp;
    officer.maxHp = hp;
    officer.role = 'police';
    officer.spriteVariant = 'police';
    officer.name = undefined;
    officer.shirtColor = '#38bdf8';
    officer.hasUmbrella = false;
    officer.umbrellaColor = '#000';
    officer.umbrellaIndex = 0;
    officer.weapon = weapon;
    officer.fireCooldown = 0.85;
    officer.aiTimer = 0.2;
    officer.windupTimer = 0;
    officer.hitFlash = 0;
    officer.shootAnimTimer = 0;
    officer.walkCycle = 0;
    officer.targetX = targetX;
    officer.targetY = targetY;
    officer.isMissionTarget = false;
    officer.pedState = undefined;
    officer.path = undefined;
    officer.pathIdx = 0;
    officer.pathCooldown = this.rng.range(0.1, 0.45);
    officer.tacticalRole = tacticalRole ?? this.rng.pick(TACTICAL_ROLES);
    officer.inCover = false;
    npcs.push(officer);
    return officer;
  }

  /**
   * Deploys a high-wanted police roadblock: two angled police vehicles flanking the road
   * (armoured tactical vans at 4★–5★), two armed officers behind cover, and a spike strip.
   */
  public spawnRoadblock(
    vehicles: VehicleEntity[],
    npcs: NpcEntity[],
    spikeStrips: SpikeStripEntity[],
    cx: number,
    cy: number,
    roadAngle: number,
    crossAngle: number,
    playerX: number,
    playerY: number,
    stars = 3
  ): SpikeStripEntity {
    const crossX = Math.cos(crossAngle);
    const crossY = Math.sin(crossAngle);
    const alongX = Math.cos(roadAngle);
    const alongY = Math.sin(roadAngle);

    const barricadeKind = stars >= 4 ? 'armoured_van' : 'police_cruiser';
    const officerWeapon: WeaponId = stars >= 4 ? 'shotgun' : 'smg';
    const officerHp = stars >= 5 ? 108 : stars >= 4 ? 92 : 74;

    // Two vehicles positioned left & right of center, angled across the lanes
    const c1 = this.spawnVehicle(
      vehicles,
      barricadeKind,
      cx - crossX * 42,
      cy - crossY * 42,
      crossAngle + 0.24,
      false
    );
    c1.isPolice = true;
    c1.isRoadblock = true;

    const c2 = this.spawnVehicle(
      vehicles,
      'police_cruiser',
      cx + crossX * 42,
      cy + crossY * 42,
      crossAngle - 0.24,
      false
    );
    c2.isPolice = true;
    c2.isRoadblock = true;

    // Two tactical officers taking cover behind the barricade
    this.spawnPoliceOfficer(
      npcs,
      cx - crossX * 46 - alongX * 36,
      cy - crossY * 46 - alongY * 36,
      playerX,
      playerY,
      'cover',
      officerWeapon,
      officerHp
    );
    this.spawnPoliceOfficer(
      npcs,
      cx + crossX * 46 - alongX * 36,
      cy + crossY * 46 - alongY * 36,
      playerX,
      playerY,
      'flank_left',
      stars >= 4 ? 'smg' : 'pistol',
      officerHp
    );

    // Deploy spike strip right across the center lane opening
    const strip: SpikeStripEntity = {
      id: this.allocateId(),
      x: cx,
      y: cy,
      angle: crossAngle,
      length: 92,
      width: 14,
      triggered: false,
    };
    spikeStrips.push(strip);
    return strip;
  }

  public spawnEmergencyResponder(
    vehicles: VehicleEntity[],
    responderKind: 'ambulance' | 'fire_engine',
    targetX: number,
    targetY: number
  ): VehicleEntity | null {
    const angle = this.rng.range(0, Math.PI * 2);
    const spawnDist = 640;
    const sx = Math.max(200, Math.min(BAY_EAST_X - 90, targetX + Math.cos(angle) * spawnDist));
    const sy = Math.max(200, Math.min(SEA_START_Y - 60, targetY + Math.sin(angle) * spawnDist));
    const heading = Math.atan2(targetY - sy, targetX - sx);
    const vehKind: VehicleKind = responderKind === 'fire_engine' ? 'gold_truck' : 'armoured_van';
    const v = this.spawnVehicle(vehicles, vehKind, sx, sy, heading, false, false);
    v.responderKind = responderKind;
    v.responderTargetX = targetX;
    v.responderTargetY = targetY;
    v.responderDwellTimer = 8.5;
    return v;
  }

  public updateAmbientTrafficAndPedestrians(
    dt: number,
    cam: CameraState,
    vehicles: VehicleEntity[],
    npcs: NpcEntity[],
    opts?: {
      maxTraffic?: number;
      maxPedestrians?: number;
      rainIntensity?: number;
      despawnDist?: number;
    }
  ): void {
    this.trafficSpawnTimer -= dt;
    const targetTrafficCap = opts?.maxTraffic ?? MAX_AMBIENT_TRAFFIC;
    const targetPedCap = opts?.maxPedestrians ?? MAX_AMBIENT_PEDESTRIANS;
    const pedDespawnDist = opts?.despawnDist ?? 1550;
    const vehDespawnDist = Math.max(1450, pedDespawnDist);
    const rainActive = (opts?.rainIntensity ?? 0) > 0.15;

    // Despawn & pool far-away ambient traffic, finished responders, & civilians in-place
    for (let i = vehicles.length - 1; i >= 0; i--) {
      const v = vehicles[i];
      const dist = Math.hypot(v.x - cam.x, v.y - cam.y);
      if ((v.isTraffic || (v.responderKind && (v.responderDwellTimer ?? 0) <= 0)) && dist >= vehDespawnDist) {
        vehicles.splice(i, 1);
        this.releaseVehicle(v);
      }
    }
    for (let i = npcs.length - 1; i >= 0; i--) {
      const n = npcs[i];
      if (n.role === 'civilian' && Math.hypot(n.x - cam.x, n.y - cam.y) >= pedDespawnDist) {
        npcs.splice(i, 1);
        this.releaseNpc(n);
      }
    }

    if (this.trafficSpawnTimer > 0) return;
    this.trafficSpawnTimer = 0.48;

    // Maintain adaptive quality-tier traffic count along the lane graph near the camera ring
    let trafficCount = 0;
    for (const v of vehicles) if (v.isTraffic) trafficCount++;

    const carsToSpawn = Math.min(3, Math.max(0, targetTrafficCap - trafficCount));
    for (let s = 0; s < carsToSpawn; s++) {
      this.trySpawnTrafficVehicle(cam, vehicles);
    }

    // Maintain adaptive quality-tier pedestrians on sidewalks near the camera ring
    let civCount = 0;
    for (const n of npcs) if (n.role === 'civilian') civCount++;

    const pedsToSpawn = Math.min(5, Math.max(0, targetPedCap - civCount));
    for (let s = 0; s < pedsToSpawn; s++) {
      this.trySpawnPedestrian(cam, npcs, rainActive);
    }
  }

  private trySpawnTrafficVehicle(cam: CameraState, vehicles: VehicleEntity[]): void {
    if (this.trafficGraph && this.trafficGraph.edges.length > 0) {
      const spot = this.trafficGraph.pickEdgeNearRing(cam.x, cam.y, 500, 960, this.rng);
      if (spot) {
        // Ensure no existing vehicle is right on top of the spawn point
        const tooClose = vehicles.some((v) => Math.hypot(v.x - spot.x, v.y - spot.y) < 105);
        if (!tooClose) {
          const kind = this.rng.pick(TRAFFIC_POOL_KINDS);
          const v = this.spawnVehicle(vehicles, kind, spot.x, spot.y, spot.angle, true);
          v.laneEdgeId = spot.edge.id;
          v.laneProgress = spot.progress;
          v.aiLaneDir = spot.edge.dir;
          return;
        }
      }
    }

    // Fallback road spawning if graph has no matching ring edge
    if (ROADS.length <= 1) return;
    const road = ROADS[this.rng.int(0, ROADS.length - 2)];
    const rx =
      road.orientation === 'h'
        ? cam.x + (this.rng.chance(0.5) ? -680 : 680)
        : road.x + road.w * 0.5 + (this.rng.chance(0.5) ? -24 : 24);
    const ry =
      road.orientation === 'v'
        ? cam.y + (this.rng.chance(0.5) ? -540 : 540)
        : road.y + road.h * 0.5 + (this.rng.chance(0.5) ? -24 : 24);

    if (rx > 200 && rx < BAY_EAST_X - 80 && ry > 220 && ry < SEA_START_Y - 40) {
      if (vehicles.some((v) => Math.hypot(v.x - rx, v.y - ry) < 105)) return;
      const kind = this.rng.pick(TRAFFIC_POOL_KINDS);
      const dir =
        road.orientation === 'h'
          ? this.rng.chance(0.5)
            ? 0
            : 2
          : this.rng.chance(0.5)
            ? 1
            : 3;
      const dirAngles = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
      const v = this.spawnVehicle(vehicles, kind, rx, ry, dirAngles[dir], true);
      v.aiLaneDir = dir;
    }
  }

  private trySpawnPedestrian(cam: CameraState, npcs: NpcEntity[], rainActive = false): void {
    const a = this.rng.range(0, Math.PI * 2);
    const dist = this.rng.range(430, 920);
    let px = cam.x + Math.cos(a) * dist;
    let py = cam.y + Math.sin(a) * dist;

    if (px <= 180 || px >= BAY_EAST_X - 60 || py <= 180 || py >= SEA_START_Y - 40) return;

    // Snap onto a nearby sidewalk cell when NavGrid is available
    if (this.navGrid) {
      const cell = this.navGrid.worldToCell(px, py);
      const sidewalk = this.navGrid.findNearestWalkableCell(cell.col, cell.row, true);
      if (!sidewalk) return;
      const worldPt = this.navGrid.cellToWorld(sidewalk.col, sidewalk.row);
      px = worldPt.x + this.rng.range(-16, 16);
      py = worldPt.y + this.rng.range(-16, 16);
    }

    if (this.collision.collidesBuilding(px, py, 16)) return;

    const initAngle = this.rng.range(0, Math.PI * 2);
    const umbIdx = this.rng.int(0, UMBRELLA_COLORS.length - 1);
    const ent = this.npcPool.acquire();
    ent.id = this.allocateId();
    ent.x = px;
    ent.y = py;
    ent.prevX = px;
    ent.prevY = py;
    ent.vx = 0;
    ent.vy = 0;
    ent.angle = initAngle;
    ent.prevAngle = initAngle;
    ent.hp = 30;
    ent.maxHp = 30;
    ent.role = 'civilian';
    ent.spriteVariant = this.rng.chance(0.5) ? 'civilian_a' : 'civilian_b';
    ent.name = undefined;
    ent.shirtColor = this.rng.pick(SHIRT_COLORS);
    // Only open monsoon umbrellas when rain is actually falling
    ent.hasUmbrella = rainActive && this.rng.chance(0.68);
    ent.umbrellaColor = UMBRELLA_COLORS[umbIdx];
    ent.umbrellaIndex = umbIdx;
    ent.weapon = 'fists';
    ent.fireCooldown = 1;
    ent.aiTimer = this.rng.range(0.1, 0.7);
    ent.windupTimer = 0;
    ent.hitFlash = 0;
    ent.shootAnimTimer = 0;
    ent.walkCycle = 0;
    ent.targetX = px + this.rng.range(-180, 180);
    ent.targetY = py + this.rng.range(-180, 180);
    ent.scheduleHomeX = px;
    ent.scheduleHomeY = py;
    ent.socialActivity = 'none';
    ent.aiLod = 0;
    ent.isRoadObstacle = false;
    ent.isMissionTarget = false;
    ent.pedState = 'wander';
    ent.pedStateTimer = 0;
    ent.callReported = false;
    ent.path = undefined;
    ent.pathIdx = 0;
    ent.pathCooldown = this.rng.range(0.2, 1.2);
    ent.tacticalRole = undefined;
    ent.inCover = false;
    npcs.push(ent);
  }

  /**
   * Deterministically clears and populates exact counts of NPCs and vehicles around a focus area
   * for Stage 0 benchmark stress scenarios (50/100/200 NPCs, 20/40/80 vehicles).
   * Uses an isolated SeededRng so every run is 100% reproducible.
   */
  public populateBenchmarkEntities(
    vehicles: VehicleEntity[],
    npcs: NpcEntity[],
    centerX: number,
    centerY: number,
    targetNpcs: number,
    targetVehicles: number,
    seed: number
  ): { spawnedNpcs: number; spawnedVehicles: number } {
    for (let i = 0; i < vehicles.length; i++) this.releaseVehicle(vehicles[i]);
    vehicles.length = 0;
    for (let i = 0; i < npcs.length; i++) this.releaseNpc(npcs[i]);
    npcs.length = 0;

    const benchRng = new SeededRng(seed);
    const dirAngles = [0, Math.PI / 2, Math.PI, -Math.PI / 2];

    // 1. Spawn exact targetVehicles along the TrafficGraph (or road fallback)
    let vehSpawned = 0;
    const edges = this.trafficGraph?.edges ?? [];
    for (let attempt = 0; attempt < targetVehicles * 8 && vehSpawned < targetVehicles; attempt++) {
      let vx = centerX;
      let vy = centerY;
      let vAngle = 0;
      let vDir = 0;
      let edgeId: number | undefined;
      let laneProg: number | undefined;

      if (edges.length > 0) {
        const edge = edges[benchRng.int(0, edges.length - 1)];
        const prog = benchRng.range(0.06, 0.94);
        vx = edge.startX + (edge.endX - edge.startX) * prog;
        vy = edge.startY + (edge.endY - edge.startY) * prog;
        vAngle = Math.atan2(edge.endY - edge.startY, edge.endX - edge.startX);
        vDir = edge.dir;
        edgeId = edge.id;
        laneProg = prog;
      } else if (ROADS.length > 0) {
        const road = ROADS[benchRng.int(0, ROADS.length - 1)];
        vx = road.x + benchRng.range(20, Math.max(24, road.w - 20));
        vy = road.y + benchRng.range(20, Math.max(24, road.h - 20));
        vDir = road.orientation === 'h' ? (benchRng.chance(0.5) ? 0 : 2) : (benchRng.chance(0.5) ? 1 : 3);
        vAngle = dirAngles[vDir];
      }

      if (vx <= 180 || vx >= BAY_EAST_X - 70 || vy <= 180 || vy >= SEA_START_Y - 50) continue;
      // Keep light separation while still allowing dense 80-car stress packs
      let overlaps = false;
      for (let j = 0; j < vehicles.length; j++) {
        if (Math.hypot(vehicles[j].x - vx, vehicles[j].y - vy) < 42) {
          overlaps = true;
          break;
        }
      }
      if (overlaps && attempt < targetVehicles * 5) continue;

      const kind = TRAFFIC_POOL_KINDS[benchRng.int(0, TRAFFIC_POOL_KINDS.length - 1)];
      const v = this.spawnVehicle(vehicles, kind, vx, vy, vAngle, true);
      v.laneEdgeId = edgeId;
      v.laneProgress = laneProg;
      v.aiLaneDir = vDir;
      vehSpawned++;
    }

    // 2. Spawn exact targetNpcs clustered deterministically around the benchmark focus
    let npcSpawned = 0;
    for (let attempt = 0; attempt < targetNpcs * 10 && npcSpawned < targetNpcs; attempt++) {
      const angle = benchRng.range(0, Math.PI * 2);
      const radius = benchRng.range(70, 920);
      let px = centerX + Math.cos(angle) * radius;
      let py = centerY + Math.sin(angle) * radius;
      px = Math.max(200, Math.min(BAY_EAST_X - 80, px));
      py = Math.max(200, Math.min(SEA_START_Y - 60, py));

      if (this.navGrid) {
        const cell = this.navGrid.worldToCell(px, py);
        const walkable = this.navGrid.findNearestWalkableCell(cell.col, cell.row, attempt % 3 !== 0);
        if (walkable) {
          const wp = this.navGrid.cellToWorld(walkable.col, walkable.row);
          px = wp.x + benchRng.range(-18, 18);
          py = wp.y + benchRng.range(-18, 18);
        }
      }
      if (this.collision.collidesBuilding(px, py, 14)) continue;

      const initAngle = benchRng.range(0, Math.PI * 2);
      const umbIdx = benchRng.int(0, UMBRELLA_COLORS.length - 1);
      const ent = this.npcPool.acquire();
      ent.id = this.allocateId();
      ent.x = px;
      ent.y = py;
      ent.prevX = px;
      ent.prevY = py;
      ent.vx = 0;
      ent.vy = 0;
      ent.angle = initAngle;
      ent.prevAngle = initAngle;
      ent.hp = 30;
      ent.maxHp = 30;
      ent.role = 'civilian';
      ent.spriteVariant = benchRng.chance(0.5) ? 'civilian_a' : 'civilian_b';
      ent.name = undefined;
      ent.shirtColor = SHIRT_COLORS[benchRng.int(0, SHIRT_COLORS.length - 1)];
      ent.hasUmbrella = benchRng.chance(0.65);
      ent.umbrellaColor = UMBRELLA_COLORS[umbIdx];
      ent.umbrellaIndex = umbIdx;
      ent.weapon = 'fists';
      ent.fireCooldown = 1;
      ent.aiTimer = benchRng.range(0.1, 0.7);
      ent.windupTimer = 0;
      ent.hitFlash = 0;
      ent.shootAnimTimer = 0;
      ent.walkCycle = benchRng.range(0, Math.PI * 2);
      ent.targetX = px + benchRng.range(-180, 180);
      ent.targetY = py + benchRng.range(-180, 180);
      ent.isMissionTarget = false;
      ent.pedState = 'wander';
      ent.pedStateTimer = 0;
      ent.callReported = false;
      ent.path = undefined;
      ent.pathIdx = 0;
      ent.pathCooldown = benchRng.range(0.2, 1.2);
      ent.tacticalRole = undefined;
      ent.inCover = false;
      npcs.push(ent);
      npcSpawned++;
    }

    return { spawnedNpcs: npcSpawned, spawnedVehicles: vehSpawned };
  }
}
