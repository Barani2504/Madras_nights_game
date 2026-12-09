import { MarinaAudio } from './audio';
import { MAIN_MISSIONS } from './missions';
import {
  BuildingRect,
  GameSettings,
  HudSnapshot,
  MissionData,
  ObjectiveData,
  SaveState,
  VehicleKind,
  WeaponId,
} from './types';
import {
  BAY_EAST_X,
  BUILDINGS,
  DISTRICT_LABELS,
  FILM_REELS,
  getDistrictAt,
  INITIAL_PARKED_VEHICLES,
  LANDMARKS,
  LAUNDRY_LINES,
  PALM_TREES,
  RADIO_STATIONS,
  ROADS,
  SEA_START_Y,
  STREET_LAMPS,
  STUNT_RAMPS,
  VEHICLE_SPECS,
  WEAPONS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './worldData';

interface VehicleEntity {
  id: number;
  kind: VehicleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  hp: number;
  maxHp: number;
  isTraffic: boolean;
  isPolice: boolean;
  isMissionVehicle?: boolean;
  driverIsPlayer: boolean;
  airTimer: number; // for stunt jumps!
  sirenPhase: number;
  aiLaneDir: number; // 0:E,1:S,2:W,3:N
  aiTurnCooldown: number;
  hitFlash: number;
}

interface NpcEntity {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  hp: number;
  maxHp: number;
  role: 'civilian' | 'enemy' | 'police' | 'ally' | 'boss';
  name?: string;
  shirtColor: string;
  hasUmbrella: boolean;
  umbrellaColor: string;
  weapon: WeaponId;
  fireCooldown: number;
  aiTimer: number;
  windupTimer: number; // visible telegraph before boss/heavy burst
  hitFlash: number;
  targetX: number;
  targetY: number;
  isMissionTarget?: boolean;
}

interface BulletEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  fromPlayerOrAlly: boolean;
  life: number;
  color: string;
}

interface ParticleEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
}

interface SkidMark {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  alpha: number;
}

interface RainDrop {
  x: number;
  y: number;
  len: number;
  speed: number;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onMissionPassed: (mission: MissionData, cashEarned: number) => void;
  onPlayerDown: (reason: 'WASTED' | 'BUSTED') => void;
  onSaveChanged: (save: SaveState) => void;
  onTogglePause: () => void;
  onToggleMap: () => void;
  onStartOutroCutscene: (mission: MissionData) => void;
}

export class MarinaEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private audio: MarinaAudio;
  private callbacks: EngineCallbacks;

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private hudEmitAccum = 0;

  private mode: 'TITLE_DEMO' | 'PLAYING' | 'PAUSED' = 'TITLE_DEMO';
  private settings: GameSettings;
  private save: SaveState;

  // Player state
  private player = {
    x: 520,
    y: 1835,
    vx: 0,
    vy: 0,
    angle: 0,
    hp: 100,
    maxHp: 100,
    armour: 50,
    maxArmour: 100,
    weapon: 'fists' as WeaponId,
    attackCooldown: 0,
    meleeSwingTimer: 0,
    hitFlash: 0,
    vehicleId: null as number | null,
    walkCycle: 0,
  };

  // Camera
  private cam = {
    x: 2320,
    y: 720,
    shake: 0,
    demoTime: 0,
  };

  // Juice timers
  private hitstopTimer = 0;
  private slowMoTimer = 0;
  private worldTime = 0;
  private timeOfDay: 'night' | 'dawn' | 'monsoon_storm' | 'sunrise' = 'night';

  // Wanted System
  private wantedLevel = 0;
  private wantedHeat = 0;
  private wantedCooldown = 0;
  private policeSpawnTimer = 0;
  private sirenTimer = 0;

  // Radio
  private radioIndex = 0;
  private radioPopupTimer = 0;

  // Toast
  private toastText: string | null = null;
  private toastTimer = 0;

  // Active Mission State
  private activeMission: MissionData | null = null;
  private objectiveIdx = 0;
  private raceWaypointIdx = 0;
  private surviveTimer = 0;
  private missionTimer: number | null = null;
  private missionTargetKillCount = 0;
  private missionTargetKilled = 0;
  private customWaypoint: { x: number; y: number } | null = null;

  // Entities (pooled/capped)
  private nextEntityId = 1;
  private vehicles: VehicleEntity[] = [];
  private npcs: NpcEntity[] = [];
  private bullets: BulletEntity[] = [];
  private particles: ParticleEntity[] = [];
  private skids: SkidMark[] = [];
  private raindrops: RainDrop[] = [];
  private trafficSpawnTimer = 0;

  // Input state
  private heldKeys = new Set<string>();
  private mouseScreenX = 0;
  private mouseScreenY = 0;
  private mouseDown = false;
  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundBlur: () => void;
  private boundMouseMove: (e: MouseEvent) => void;
  private boundMouseDown: (e: MouseEvent) => void;
  private boundMouseUp: (e: MouseEvent) => void;
  private boundWheel: (e: WheelEvent) => void;
  private boundResize: () => void;

  private viewW = 1280;
  private viewH = 720;

  constructor(
    canvas: HTMLCanvasElement,
    audio: MarinaAudio,
    initialSave: SaveState,
    initialSettings: GameSettings,
    callbacks: EngineCallbacks
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not initialize 2D context');
    this.ctx = context;
    this.audio = audio;
    this.save = { ...initialSave };
    this.settings = { ...initialSettings };
    this.callbacks = callbacks;

    this.initRaindrops();
    this.seedInitialWorld();

    this.boundKeyDown = this.handleKeyDown.bind(this);
    this.boundKeyUp = this.handleKeyUp.bind(this);
    this.boundBlur = this.handleBlur.bind(this);
    this.boundMouseMove = this.handleMouseMove.bind(this);
    this.boundMouseDown = this.handleMouseDown.bind(this);
    this.boundMouseUp = this.handleMouseUp.bind(this);
    this.boundWheel = this.handleWheel.bind(this);
    this.boundResize = this.handleResize.bind(this);

    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('blur', this.boundBlur);
    canvas.addEventListener('mousemove', this.boundMouseMove);
    canvas.addEventListener('mousedown', this.boundMouseDown);
    window.addEventListener('mouseup', this.boundMouseUp);
    canvas.addEventListener('wheel', this.boundWheel, { passive: true });
    window.addEventListener('resize', this.boundResize);

    this.handleResize();
    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public dispose(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('blur', this.boundBlur);
    this.canvas.removeEventListener('mousemove', this.boundMouseMove);
    this.canvas.removeEventListener('mousedown', this.boundMouseDown);
    window.removeEventListener('mouseup', this.boundMouseUp);
    this.canvas.removeEventListener('wheel', this.boundWheel);
    window.removeEventListener('resize', this.boundResize);
  }

  public setMode(mode: 'TITLE_DEMO' | 'PLAYING' | 'PAUSED'): void {
    this.mode = mode;
    if (mode !== 'PLAYING') {
      this.heldKeys.clear();
      this.mouseDown = false;
    }
    this.emitHud();
  }

  public updateSettings(settings: GameSettings): void {
    this.settings = { ...settings };
    this.audio.setMuted(settings.muted);
    this.audio.setRadioEnabled(settings.radioEnabled);
    this.initRaindrops();
  }

  public updateSave(save: SaveState): void {
    this.save = { ...save };
    if (!this.save.unlockedWeapons.includes(this.player.weapon)) {
      this.player.weapon = this.save.unlockedWeapons[0] || 'fists';
    }
    this.emitHud();
  }

  public setCustomWaypoint(pt: { x: number; y: number } | null): void {
    this.customWaypoint = pt;
    this.emitHud();
  }

  public cycleRadio(): void {
    this.audio.unlock();
    this.radioIndex = (this.radioIndex + 1) % RADIO_STATIONS.length;
    const st = RADIO_STATIONS[this.radioIndex];
    this.audio.setStation(st.id);
    this.radioPopupTimer = 4.0;
    this.emitHud();
  }

  public selectWeapon(w: WeaponId): void {
    if (this.save.unlockedWeapons.includes(w)) {
      this.player.weapon = w;
      this.emitHud();
    }
  }

  public respawnAtGarage(): void {
    const garage = LANDMARKS.gears_garage;
    this.player.x = garage.x;
    this.player.y = garage.y;
    this.player.hp = this.player.maxHp;
    this.player.armour = 50;
    this.player.vehicleId = null;
    this.wantedLevel = 0;
    this.wantedHeat = 0;
    this.wantedCooldown = 0;
    this.bullets = [];
    this.npcs = this.npcs.filter((n) => n.role === 'civilian');
    this.activeMission = null;
    this.missionTimer = null;
    this.timeOfDay = 'night';
    this.ensureNearbyVehicle(garage.x - 55, garage.y + 45, 'rusty_sedan');
    this.showToast("Back at Gears' Garage · Free Roam");
    this.emitHud();
  }

  public startMission(mission: MissionData): void {
    this.activeMission = mission;
    this.objectiveIdx = 0;
    this.raceWaypointIdx = 0;
    this.surviveTimer = 0;
    this.missionTimer = null;
    this.wantedLevel = 0;
    this.wantedHeat = 0;
    this.wantedCooldown = 0;
    this.bullets = [];
    this.timeOfDay = mission.timeOfDay ?? 'night';

    // Heal player slightly and restore partial armour for crisp mission pacing
    this.player.hp = this.player.maxHp;
    this.player.armour = Math.max(this.player.armour, 65);
    this.player.vehicleId = null;

    // Clear previous mission NPCs
    this.npcs = this.npcs.filter((n) => n.role === 'civilian');

    // Place player at mission start landmark (on the street safely outside buildings)
    const startLm = LANDMARKS[mission.startMarker] ?? LANDMARKS.gears_garage;
    const safeStart = this.findSafeSpotNear(startLm.x, startLm.y);
    this.player.x = safeStart.x;
    this.player.y = safeStart.y;
    this.cam.x = this.player.x;
    this.cam.y = this.player.y;

    // Ensure a reliable vehicle is nearby if mission starts on foot
    if (mission.id !== 'm01_gate_open') {
      const defaultRide: VehicleKind =
        mission.act >= 4 ? 'armoured_van' : mission.act >= 2 ? 'sports_coupe' : 'rusty_sedan';
      this.ensureNearbyVehicle(safeStart.x + 72, safeStart.y + 24, defaultRide);
    }

    // Unlock weapon early if mission gives pipe/pistol on start
    if (mission.id === 'm02_static_on_the_line' && !this.save.unlockedWeapons.includes('pipe')) {
      this.grantWeapon('pipe');
    }
    if (mission.number >= 3 && !this.save.unlockedWeapons.includes('pistol')) {
      this.grantWeapon('pistol');
    }
    if (mission.number >= 8 && !this.save.unlockedWeapons.includes('smg')) {
      this.grantWeapon('smg');
    }

    this.activateCurrentObjective();
    this.emitHud();
  }

  public startFreeRoam(): void {
    this.activeMission = null;
    this.missionTimer = null;
    this.timeOfDay = 'night';
    const garage = LANDMARKS.gears_garage;
    const spot = this.findSafeSpotNear(garage.x, garage.y);
    this.player.x = spot.x;
    this.player.y = spot.y;
    this.player.hp = this.player.maxHp;
    this.player.armour = Math.max(this.player.armour, 60);
    this.player.vehicleId = null;
    this.cam.x = this.player.x;
    this.cam.y = this.player.y;
    this.ensureNearbyVehicle(spot.x - 65, spot.y + 28, 'sports_coupe');
    this.showToast('Free Roam in Marina · Open Mission Log (Esc) anytime');
    this.emitHud();
  }

  private grantWeapon(w: WeaponId): void {
    if (!this.save.unlockedWeapons.includes(w)) {
      this.save = {
        ...this.save,
        unlockedWeapons: [...this.save.unlockedWeapons, w],
      };
      this.player.weapon = w;
      this.callbacks.onSaveChanged({ ...this.save });
      this.showToast(`Unlocked: ${WEAPONS[w].name}`);
    }
  }

  private showToast(text: string): void {
    this.toastText = text;
    this.toastTimer = 3.6;
  }

  private initRaindrops(): void {
    const count =
      this.settings.rainIntensity === 'storm'
        ? 180
        : this.settings.rainIntensity === 'light'
          ? 55
          : 110;
    this.raindrops = [];
    for (let i = 0; i < count; i++) {
      this.raindrops.push({
        x: Math.random() * 1920,
        y: Math.random() * 1080,
        len: 12 + Math.random() * 18,
        speed: 520 + Math.random() * 280,
      });
    }
  }

  private seedInitialWorld(): void {
    this.vehicles = [];
    for (const v of INITIAL_PARKED_VEHICLES) {
      this.spawnVehicle(v.kind, v.x, v.y, v.angle, false);
    }
  }

  private spawnVehicle(
    kind: VehicleKind,
    x: number,
    y: number,
    angle: number,
    isTraffic: boolean,
    isMissionVehicle = false
  ): VehicleEntity {
    const spec = VEHICLE_SPECS[kind];
    const safe = this.findSafeSpotNear(x, y);
    const ent: VehicleEntity = {
      id: this.nextEntityId++,
      kind,
      x: safe.x,
      y: safe.y,
      vx: 0,
      vy: 0,
      angle,
      hp: spec.maxHp,
      maxHp: spec.maxHp,
      isTraffic,
      isPolice: kind === 'police_cruiser',
      isMissionVehicle,
      driverIsPlayer: false,
      airTimer: 0,
      sirenPhase: Math.random() * 6,
      aiLaneDir: Math.floor(Math.random() * 4),
      aiTurnCooldown: 1 + Math.random() * 2,
      hitFlash: 0,
    };
    this.vehicles.push(ent);
    return ent;
  }

  private ensureNearbyVehicle(x: number, y: number, kind: VehicleKind): VehicleEntity {
    const existing = this.vehicles.find(
      (v) => !v.driverIsPlayer && Math.hypot(v.x - x, v.y - y) < 160 && v.kind === kind
    );
    if (existing) return existing;
    return this.spawnVehicle(kind, x, y, 0, false, true);
  }

  private findSafeSpotNear(x: number, y: number): { x: number; y: number } {
    const clampedX = Math.max(240, Math.min(BAY_EAST_X - 40, x));
    const clampedY = Math.max(280, Math.min(WORLD_HEIGHT - 80, y));
    if (!this.collidesBuilding(clampedX, clampedY, 22)) {
      return { x: clampedX, y: clampedY };
    }
    for (let r = 36; r <= 240; r += 36) {
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 4) {
        const tx = clampedX + Math.cos(a) * r;
        const ty = clampedY + Math.sin(a) * r;
        if (
          tx > 220 &&
          tx < BAY_EAST_X - 30 &&
          ty > 260 &&
          ty < SEA_START_Y - 20 &&
          !this.collidesBuilding(tx, ty, 24)
        ) {
          return { x: tx, y: ty };
        }
      }
    }
    return { x: 1180, y: 1960 };
  }

  private activateCurrentObjective(): void {
    if (!this.activeMission) return;
    const obj = this.activeMission.objectives[this.objectiveIdx];
    if (!obj) return;

    this.surviveTimer = obj.type === 'SURVIVE_TIME' ? obj.value ?? 20 : 0;
    this.raceWaypointIdx = 0;
    this.missionTimer = obj.timeLimit ?? null;
    this.missionTargetKillCount = 0;
    this.missionTargetKilled = 0;

    if (obj.triggerWanted && obj.triggerWanted > this.wantedLevel) {
      this.setWantedLevel(obj.triggerWanted);
    }

    const lm = LANDMARKS[obj.targetMarker] ?? LANDMARKS.gears_garage;

    if (obj.spawnVehicle) {
      this.ensureNearbyVehicle(lm.x + 56, lm.y + 18, obj.spawnVehicle);
    }

    if (obj.type === 'KILL_TARGET') {
      const count = obj.value ?? 4;
      this.spawnMissionEnemies(lm.x, lm.y, count, obj.enemyGroup ?? 'loan_sharks');
      this.missionTargetKillCount = count;
    }

    if (obj.type === 'SURVIVE_TIME') {
      this.spawnMissionEnemies(lm.x, lm.y, 4, obj.enemyGroup ?? 'zafar_gang');
    }

    if (obj.withAllies) {
      this.spawnMissionAllies(this.player.x, this.player.y, 3);
    }
  }

  private spawnMissionEnemies(
    cx: number,
    cy: number,
    count: number,
    group: NonNullable<ObjectiveData['enemyGroup']>
  ): void {
    for (let i = 0; i < count; i++) {
      const isBoss = group === 'boss_rathnavel' && i === 0;
      const angle = (i / Math.max(1, count)) * Math.PI * 2;
      const dist = isBoss ? 120 : 95 + Math.random() * 90;
      const pos = this.findSafeSpotNear(cx + Math.cos(angle) * dist, cy + Math.sin(angle) * dist);
      const shirtColor = isBoss
        ? '#ffd166'
        : group === 'police'
          ? '#38bdf8'
          : group === 'zafar_gang'
            ? '#f97316'
            : group === 'rathnavel_guards'
              ? '#e11d48'
              : '#a855f7';
      const weapon: WeaponId = isBoss
        ? 'smg'
        : group === 'loan_sharks'
          ? i % 2 === 0
            ? 'pipe'
            : 'pistol'
          : group === 'rathnavel_guards'
            ? 'smg'
            : 'pistol';
      this.npcs.push({
        id: this.nextEntityId++,
        x: pos.x,
        y: pos.y,
        vx: 0,
        vy: 0,
        angle: Math.random() * Math.PI * 2,
        hp: isBoss ? 420 : group === 'rathnavel_guards' ? 75 : 55,
        maxHp: isBoss ? 420 : group === 'rathnavel_guards' ? 75 : 55,
        role: isBoss ? 'boss' : 'enemy',
        name: isBoss ? 'SELVAM RATHNAVEL "THE MAHARAJA"' : undefined,
        shirtColor,
        hasUmbrella: false,
        umbrellaColor: '#000',
        weapon,
        fireCooldown: 0.6 + Math.random() * 0.6,
        aiTimer: Math.random() * 0.3,
        windupTimer: 0,
        hitFlash: 0,
        targetX: pos.x,
        targetY: pos.y,
        isMissionTarget: true,
      });
    }
  }

  private spawnMissionAllies(cx: number, cy: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const pos = this.findSafeSpotNear(cx + Math.cos(a) * 65, cy + Math.sin(a) * 65);
      this.npcs.push({
        id: this.nextEntityId++,
        x: pos.x,
        y: pos.y,
        vx: 0,
        vy: 0,
        angle: 0,
        hp: 140,
        maxHp: 140,
        role: 'ally',
        shirtColor: '#10b981',
        hasUmbrella: false,
        umbrellaColor: '#000',
        weapon: 'pistol',
        fireCooldown: 0.4,
        aiTimer: 0.1,
        windupTimer: 0,
        hitFlash: 0,
        targetX: pos.x,
        targetY: pos.y,
      });
    }
  }

  private completeObjective(): void {
    if (!this.activeMission) return;
    this.audio.playPickup();
    this.objectiveIdx++;
    if (this.objectiveIdx >= this.activeMission.objectives.length) {
      this.finishMission();
    } else {
      this.showToast('Objective Complete');
      this.activateCurrentObjective();
      this.emitHud();
    }
  }

  private finishMission(): void {
    const completed = this.activeMission;
    if (!completed) return;
    this.activeMission = null;
    this.missionTimer = null;
    this.wantedLevel = 0;
    this.wantedHeat = 0;
    this.wantedCooldown = 0;

    // Clear mission hostiles & allies cleanly
    this.npcs = this.npcs.filter((n) => n.role === 'civilian');

    // Apply rewards
    const newCompletedIds = completed.isSide
      ? this.save.completedMissionIds
      : Array.from(new Set([...this.save.completedMissionIds, completed.id]));

    const nextIdx = completed.isSide
      ? this.save.currentMissionIndex
      : Math.min(
          MAIN_MISSIONS.length - 1,
          Math.max(this.save.currentMissionIndex, completed.number)
        );

    const unlockedWeapons = [...this.save.unlockedWeapons];
    if (completed.unlocksWeapon && !unlockedWeapons.includes(completed.unlocksWeapon)) {
      unlockedWeapons.push(completed.unlocksWeapon);
      this.player.weapon = completed.unlocksWeapon;
    }

    // Side Beat Cop rewards armour
    if (completed.id === 's03_beat_cop') {
      this.player.armour = this.player.maxArmour;
    }

    this.save = {
      ...this.save,
      cash: this.save.cash + completed.rewardCash,
      completedMissionIds: newCompletedIds,
      currentMissionIndex: nextIdx,
      unlockedWeapons,
      respect: this.save.respect + (completed.isSide ? 15 : 50),
    };

    this.callbacks.onSaveChanged({ ...this.save });
    this.audio.playMissionPassed();

    if (completed.outroCutscene && completed.outroCutscene.length > 0) {
      this.callbacks.onStartOutroCutscene(completed);
    } else {
      this.callbacks.onMissionPassed(completed, completed.rewardCash);
    }
    this.emitHud();
  }

  private setWantedLevel(stars: number): void {
    const clamped = Math.max(0, Math.min(5, Math.round(stars)));
    if (clamped > this.wantedLevel) {
      this.audio.playSirenChirp();
      this.wantedCooldown = 14 + clamped * 3;
    }
    this.wantedLevel = clamped;
    this.wantedHeat = clamped * 20;
  }

  private addWantedHeat(amount: number): void {
    this.wantedHeat = Math.min(100, this.wantedHeat + amount);
    const newLevel = Math.min(5, Math.ceil(this.wantedHeat / 20));
    if (newLevel > this.wantedLevel) {
      this.wantedLevel = newLevel;
      this.audio.playSirenChirp();
    }
    this.wantedCooldown = Math.max(this.wantedCooldown, 12 + this.wantedLevel * 3);
  }

  // =========================================================
  // INPUT HANDLERS
  // =========================================================
  private handleResize(): void {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    const w = Math.max(320, Math.floor(rect?.width ?? window.innerWidth));
    const h = Math.max(240, Math.floor(rect?.height ?? window.innerHeight));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.viewW = w;
    this.viewH = h;
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private handleBlur(): void {
    this.heldKeys.clear();
    this.mouseDown = false;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const key = e.key.toLowerCase();
    if (this.mode !== 'PLAYING') return;

    this.audio.unlock();

    if (key === 'escape') {
      e.preventDefault();
      this.callbacks.onTogglePause();
      return;
    }
    if (key === 'm') {
      e.preventDefault();
      this.callbacks.onToggleMap();
      return;
    }
    if (key === 'r' && !e.repeat) {
      this.cycleRadio();
      return;
    }
    if (key === 'h' && !e.repeat && this.player.vehicleId !== null) {
      this.audio.playHorn();
      this.spawnBurst(this.player.x, this.player.y, '#ffd166', 5, 70);
      return;
    }
    if ((key === 'f' || key === 'e') && !e.repeat) {
      this.handleInteractOrVehicle();
      return;
    }
    if (key === 'q' && !e.repeat) {
      const idx = this.save.unlockedWeapons.indexOf(this.player.weapon);
      const next = this.save.unlockedWeapons[(idx + 1) % this.save.unlockedWeapons.length];
      if (next) this.selectWeapon(next);
      return;
    }
    if (key === '1') this.selectWeapon('fists');
    if (key === '2') this.selectWeapon('pipe');
    if (key === '3') this.selectWeapon('pistol');
    if (key === '4') this.selectWeapon('smg');

    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) {
      e.preventDefault();
    }
    this.heldKeys.add(key);
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.heldKeys.delete(e.key.toLowerCase());
  }

  private handleMouseMove(e: MouseEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    this.mouseScreenX = e.clientX - rect.left;
    this.mouseScreenY = e.clientY - rect.top;
  }

  private handleMouseDown(e: MouseEvent): void {
    if (e.button !== 0 || this.mode !== 'PLAYING') return;
    this.audio.unlock();
    this.mouseDown = true;
  }

  private handleMouseUp(): void {
    this.mouseDown = false;
  }

  private handleWheel(e: WheelEvent): void {
    if (this.mode !== 'PLAYING') return;
    const list = this.save.unlockedWeapons;
    if (list.length <= 1) return;
    const idx = list.indexOf(this.player.weapon);
    const dir = e.deltaY > 0 ? 1 : -1;
    this.player.weapon = list[(idx + dir + list.length) % list.length];
    this.emitHud();
  }

  private handleInteractOrVehicle(): void {
    // 1. Check active INTERACT objective nearby first
    if (this.activeMission) {
      const obj = this.activeMission.objectives[this.objectiveIdx];
      if (obj && obj.type === 'INTERACT') {
        const lm = LANDMARKS[obj.targetMarker];
        if (lm && Math.hypot(this.player.x - lm.x, this.player.y - lm.y) < 110) {
          this.spawnBurst(lm.x, lm.y, '#00e5ff', 14, 130);
          this.completeObjective();
          return;
        }
      }
    }

    // 2. Exit current vehicle
    if (this.player.vehicleId !== null) {
      const v = this.vehicles.find((veh) => veh.id === this.player.vehicleId);
      if (v) {
        v.driverIsPlayer = false;
        const exitAngle = v.angle - Math.PI / 2;
        const spot = this.findSafeSpotNear(
          v.x + Math.cos(exitAngle) * 34,
          v.y + Math.sin(exitAngle) * 34
        );
        this.player.x = spot.x;
        this.player.y = spot.y;
      }
      this.player.vehicleId = null;
      this.emitHud();
      return;
    }

    // 3. Enter nearest vehicle
    let closest: VehicleEntity | null = null;
    let bestDist = 78;
    for (const v of this.vehicles) {
      const d = Math.hypot(v.x - this.player.x, v.y - this.player.y);
      if (d < bestDist) {
        bestDist = d;
        closest = v;
      }
    }
    if (closest) {
      closest.driverIsPlayer = true;
      closest.isTraffic = false;
      this.player.vehicleId = closest.id;
      this.audio.playPickup();
      if (closest.isPolice) {
        this.addWantedHeat(15);
      }
      // Check ENTER_VEHICLE objective
      if (this.activeMission) {
        const obj = this.activeMission.objectives[this.objectiveIdx];
        if (obj && obj.type === 'ENTER_VEHICLE') {
          if (!obj.spawnVehicle || closest.kind === obj.spawnVehicle) {
            this.completeObjective();
          }
        }
      }
      this.emitHud();
    }
  }

  // =========================================================
  // MAIN SIMULATION LOOP
  // =========================================================
  private loop = (timestamp: number): void => {
    const rawDt = (timestamp - this.lastTimestamp) / 1000;
    this.lastTimestamp = timestamp;
    const clampedDt = Math.min(Math.max(rawDt, 0.001), 0.05);

    if (this.mode === 'TITLE_DEMO') {
      this.updateTitleDemo(clampedDt);
      this.render();
    } else if (this.mode === 'PLAYING') {
      this.updatePlaying(clampedDt);
      this.render();
    } else {
      // PAUSED: keep rendering static frame cleanly
      this.render();
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  private updateTitleDemo(dt: number): void {
    this.worldTime += dt;
    this.cam.demoTime += dt;
    // Smooth atmospheric night-city sweep through Film Street, Neon Lotus, Marina Promenade, Lighthouse
    const t = this.cam.demoTime * 0.14;
    const stops = [
      { x: 2350, y: 780 }, // Film Street & Regal Cinema
      { x: 2940, y: 1080 }, // Neon Lotus
      { x: 2400, y: 2150 }, // Marina Promenade
      { x: 860, y: 2320 }, // Sundari Dock & Lighthouse
      { x: 1200, y: 1200 }, // Old Town Bazaar
    ];
    const seg = Math.floor(t) % stops.length;
    const next = (seg + 1) % stops.length;
    const frac = t - Math.floor(t);
    const smooth = frac * frac * (3 - 2 * frac);
    this.cam.x = stops[seg].x + (stops[next].x - stops[seg].x) * smooth;
    this.cam.y = stops[seg].y + (stops[next].y - stops[seg].y) * smooth;

    this.updateAmbientTraffic(dt);
    this.updateRain(dt);
  }

  private updatePlaying(rawDt: number): void {
    this.worldTime += rawDt;

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= rawDt;
      this.updateRain(rawDt * 0.25);
      return;
    }

    let dt = rawDt;
    if (this.slowMoTimer > 0) {
      this.slowMoTimer -= rawDt;
      dt = rawDt * 0.38;
    }

    if (this.radioPopupTimer > 0) this.radioPopupTimer = Math.max(0, this.radioPopupTimer - rawDt);
    if (this.toastTimer > 0) {
      this.toastTimer -= rawDt;
      if (this.toastTimer <= 0) this.toastText = null;
    }

    this.updatePlayer(dt);
    this.updateVehicles(dt);
    this.updateAmbientTraffic(dt);
    this.updateNpcs(dt);
    this.updateBullets(dt);
    this.updateParticles(dt);
    this.updateWantedSystem(dt);
    this.updateCollectiblesAndStunts(dt);
    this.updateMissionProgress(dt);
    this.updateRain(rawDt);

    // Smooth camera follow + slight look-ahead
    const lookAheadX = this.player.vehicleId !== null ? this.player.vx * 0.28 : 0;
    const lookAheadY = this.player.vehicleId !== null ? this.player.vy * 0.28 : 0;
    const targetCamX = Math.max(
      this.viewW * 0.35,
      Math.min(WORLD_WIDTH - this.viewW * 0.35, this.player.x + lookAheadX)
    );
    const targetCamY = Math.max(
      this.viewH * 0.35,
      Math.min(WORLD_HEIGHT - this.viewH * 0.35, this.player.y + lookAheadY)
    );
    this.cam.x += (targetCamX - this.cam.x) * Math.min(1, dt * 7.5);
    this.cam.y += (targetCamY - this.cam.y) * Math.min(1, dt * 7.5);
    this.cam.shake = Math.max(0, this.cam.shake - rawDt * 28);

    this.hudEmitAccum += rawDt;
    if (this.hudEmitAccum >= 0.08) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private updatePlayer(dt: number): void {
    this.player.attackCooldown = Math.max(0, this.player.attackCooldown - dt);
    this.player.meleeSwingTimer = Math.max(0, this.player.meleeSwingTimer - dt);
    this.player.hitFlash = Math.max(0, this.player.hitFlash - dt);

    if (this.player.vehicleId !== null) {
      const v = this.vehicles.find((veh) => veh.id === this.player.vehicleId);
      if (!v) {
        this.player.vehicleId = null;
      } else {
        this.player.x = v.x;
        this.player.y = v.y;
        this.player.vx = v.vx;
        this.player.vy = v.vy;
        this.player.angle = v.angle;
        return;
      }
    }

    // On-foot 8-direction movement
    let ix = 0;
    let iy = 0;
    if (this.heldKeys.has('w') || this.heldKeys.has('arrowup')) iy -= 1;
    if (this.heldKeys.has('s') || this.heldKeys.has('arrowdown')) iy += 1;
    if (this.heldKeys.has('a') || this.heldKeys.has('arrowleft')) ix -= 1;
    if (this.heldKeys.has('d') || this.heldKeys.has('arrowright')) ix += 1;

    const mag = Math.hypot(ix, iy);
    const sprinting = this.heldKeys.has('shift');
    const speed = sprinting ? 215 : 148;
    if (mag > 0) {
      ix /= mag;
      iy /= mag;
      this.player.vx = ix * speed;
      this.player.vy = iy * speed;
      this.player.walkCycle += dt * (sprinting ? 14 : 9);
    } else {
      this.player.vx = 0;
      this.player.vy = 0;
    }

    // Move with smooth wall sliding
    const nextX = this.player.x + this.player.vx * dt;
    const nextY = this.player.y + this.player.vy * dt;
    if (!this.isBlockedForFoot(nextX, this.player.y, 12)) this.player.x = nextX;
    if (!this.isBlockedForFoot(this.player.x, nextY, 12)) this.player.y = nextY;

    // Aim toward mouse cursor (or movement direction if mouse hasn't moved)
    const worldMouseX = this.cam.x - this.viewW / 2 + this.mouseScreenX;
    const worldMouseY = this.cam.y - this.viewH / 2 + this.mouseScreenY;
    if (this.mouseScreenX !== 0 || this.mouseScreenY !== 0) {
      this.player.angle = Math.atan2(worldMouseY - this.player.y, worldMouseX - this.player.x);
    } else if (mag > 0) {
      this.player.angle = Math.atan2(iy, ix);
    }

    // Attack / Fire on Left Click or Spacebar on foot
    if ((this.mouseDown || this.heldKeys.has(' ')) && this.player.attackCooldown <= 0) {
      this.performPlayerAttack();
    }
  }

  private performPlayerAttack(): void {
    const spec = WEAPONS[this.player.weapon];
    this.player.attackCooldown = spec.cooldown;

    if (spec.isMelee) {
      this.player.meleeSwingTimer = 0.16;
      this.audio.playMelee(spec.id === 'pipe');
      const reachX = this.player.x + Math.cos(this.player.angle) * (spec.range * 0.65);
      const reachY = this.player.y + Math.sin(this.player.angle) * (spec.range * 0.65);
      let hitSomeone = false;
      for (const npc of this.npcs) {
        if (npc.role === 'ally') continue;
        if (Math.hypot(npc.x - reachX, npc.y - reachY) < spec.range * 0.72) {
          this.damageNpc(npc, spec.damage, true);
          hitSomeone = true;
        }
      }
      if (hitSomeone) {
        this.hitstopTimer = 0.04;
        this.cam.shake = Math.max(this.cam.shake, 5);
      }
      return;
    }

    // Firearms (Pistol / SMG)
    this.audio.playGunshot(spec.id === 'smg');
    const spread = (Math.random() - 0.5) * spec.spread;
    const angle = this.player.angle + spread;
    const speed = 760;
    const muzzleX = this.player.x + Math.cos(angle) * 18;
    const muzzleY = this.player.y + Math.sin(angle) * 18;
    this.bullets.push({
      x: muzzleX,
      y: muzzleY,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      damage: spec.damage,
      fromPlayerOrAlly: true,
      life: spec.range / speed,
      color: spec.color,
    });
    this.spawnBurst(muzzleX, muzzleY, '#ffe082', 4, 110);
    this.cam.shake = Math.max(this.cam.shake, spec.id === 'smg' ? 2.8 : 4.2);

    // Firing near civilians or police raises minor heat
    if (this.wantedLevel === 0) {
      const nearbyCop = this.npcs.some(
        (n) => n.role === 'police' && Math.hypot(n.x - this.player.x, n.y - this.player.y) < 340
      );
      if (nearbyCop) this.addWantedHeat(20);
    }
  }

  private updateVehicles(dt: number): void {
    for (const v of this.vehicles) {
      const spec = VEHICLE_SPECS[v.kind];
      v.hitFlash = Math.max(0, v.hitFlash - dt);
      if (v.isPolice) v.sirenPhase += dt * 11;
      if (v.airTimer > 0) v.airTimer = Math.max(0, v.airTimer - dt);

      if (v.driverIsPlayer) {
        const throttle =
          (this.heldKeys.has('w') || this.heldKeys.has('arrowup') ? 1 : 0) -
          (this.heldKeys.has('s') || this.heldKeys.has('arrowdown') ? 1 : 0);
        const steer =
          (this.heldKeys.has('d') || this.heldKeys.has('arrowright') ? 1 : 0) -
          (this.heldKeys.has('a') || this.heldKeys.has('arrowleft') ? 1 : 0);
        const handbrake = this.heldKeys.has(' ');

        const fx = Math.cos(v.angle);
        const fy = Math.sin(v.angle);
        const rx = -fy;
        const ry = fx;

        let forwardVel = v.vx * fx + v.vy * fy;
        let lateralVel = v.vx * rx + v.vy * ry;

        if (throttle > 0) {
          forwardVel += spec.accel * dt;
        } else if (throttle < 0) {
          forwardVel -= spec.accel * 0.72 * dt;
        } else {
          forwardVel *= Math.exp(-2.1 * dt);
        }

        if (handbrake) {
          forwardVel *= Math.exp(-3.4 * dt);
        }

        forwardVel = Math.max(-spec.maxSpeed * 0.42, Math.min(spec.maxSpeed, forwardVel));

        const speedFactor = Math.min(1, Math.abs(forwardVel) / 115);
        const reverseSign = forwardVel >= -10 ? 1 : -1;
        const turnBoost = handbrake ? 1.32 : 1.0;
        v.angle += steer * spec.turnRate * turnBoost * speedFactor * reverseSign * dt;

        // Lateral friction (arcade drift physics from GDD Rule 5!)
        const grip = handbrake ? spec.driftGrip : spec.grip;
        lateralVel *= Math.exp(-grip * dt);

        const nfx = Math.cos(v.angle);
        const nfy = Math.sin(v.angle);
        const nrx = -nfy;
        const nry = nfx;
        v.vx = nfx * forwardVel + nrx * lateralVel;
        v.vy = nfy * forwardVel + nry * lateralVel;

        // Skid marks & wet spray when drifting or fast
        if ((Math.abs(lateralVel) > 65 || (handbrake && Math.abs(forwardVel) > 120)) && v.airTimer <= 0) {
          const rearX = v.x - nfx * (spec.length * 0.36);
          const rearY = v.y - nfy * (spec.length * 0.36);
          this.addSkid(rearX - nrx * 9, rearY - nry * 9, rearX - nrx * 9 - v.vx * dt, rearY - nry * 9 - v.vy * dt);
          this.addSkid(rearX + nrx * 9, rearY + nry * 9, rearX + nrx * 9 - v.vx * dt, rearY + nry * 9 - v.vy * dt);
          if (Math.random() < 0.45) {
            this.spawnParticle(rearX, rearY, -v.vx * 0.25 + (Math.random() - 0.5) * 40, -v.vy * 0.25 + (Math.random() - 0.5) * 40, 3, 'rgba(180,235,255,0.65)', 0.28);
          }
        } else if (Math.abs(forwardVel) > 150 && Math.random() < 0.25 && v.airTimer <= 0) {
          // Monsoon puddle water splash under tires
          const rearX = v.x - nfx * (spec.length * 0.3);
          const rearY = v.y - nfy * (spec.length * 0.3);
          this.spawnParticle(rearX, rearY, (Math.random() - 0.5) * 60, (Math.random() - 0.5) * 60, 2.5, 'rgba(130,220,255,0.55)', 0.22);
        }
      } else if (v.isPolice && this.wantedLevel > 0) {
        // Police chase AI
        const dx = this.player.x - v.x;
        const dy = this.player.y - v.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 60 && dist < 1100) {
          const desiredAngle = Math.atan2(dy, dx);
          const diff = normalizeAngle(desiredAngle - v.angle);
          v.angle += Math.max(-2.8 * dt, Math.min(2.8 * dt, diff));
          const chaseSpeed = Math.min(spec.maxSpeed * 0.78, 195 + this.wantedLevel * 28);
          v.vx = Math.cos(v.angle) * chaseSpeed;
          v.vy = Math.sin(v.angle) * chaseSpeed;
        } else {
          v.vx *= Math.exp(-4 * dt);
          v.vy *= Math.exp(-4 * dt);
        }
      } else if (v.isTraffic) {
        // Simple lane cruiser
        const dirAngles = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
        v.angle = dirAngles[v.aiLaneDir % 4];
        const cruiseSpeed = 125;
        v.vx = Math.cos(v.angle) * cruiseSpeed;
        v.vy = Math.sin(v.angle) * cruiseSpeed;
        v.aiTurnCooldown -= dt;
      } else {
        // Parked vehicle friction
        v.vx *= Math.exp(-4.5 * dt);
        v.vy *= Math.exp(-4.5 * dt);
      }

      // Apply movement & check collisions
      const nx = v.x + v.vx * dt;
      const ny = v.y + v.vy * dt;
      const radius = spec.width * 0.55;

      const blockedX = this.isBlockedForVehicle(nx, v.y, radius);
      const blockedY = this.isBlockedForVehicle(v.x, ny, radius);

      if (!blockedX) {
        v.x = nx;
      } else {
        const impact = Math.abs(v.vx);
        if (v.driverIsPlayer && impact > 110) {
          this.handleVehicleCrash(v, impact);
        }
        v.vx *= -0.25;
        if (v.isTraffic) v.aiLaneDir = (v.aiLaneDir + 2) % 4;
      }

      if (!blockedY) {
        v.y = ny;
      } else {
        const impact = Math.abs(v.vy);
        if (v.driverIsPlayer && impact > 110) {
          this.handleVehicleCrash(v, impact);
        }
        v.vy *= -0.25;
        if (v.isTraffic) v.aiLaneDir = (v.aiLaneDir + 2) % 4;
      }

      // Vehicle-to-NPC ramming (when moving fast)
      const speed = Math.hypot(v.vx, v.vy);
      if (v.driverIsPlayer && speed > 135 && v.airTimer <= 0) {
        for (const npc of this.npcs) {
          if (npc.role === 'ally') continue;
          if (Math.hypot(npc.x - v.x, npc.y - v.y) < radius + 14) {
            this.damageNpc(npc, 75, true);
            this.cam.shake = Math.max(this.cam.shake, 4.5);
            if (npc.role === 'civilian' || npc.role === 'police') {
              this.addWantedHeat(22);
            }
          }
        }
      }
    }

    // Vehicle-to-vehicle soft separation
    for (let i = 0; i < this.vehicles.length; i++) {
      for (let j = i + 1; j < this.vehicles.length; j++) {
        const a = this.vehicles[i];
        const b = this.vehicles[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const minDist = 36;
        if (dist > 0.01 && dist < minDist) {
          const push = (minDist - dist) * 0.5;
          const ux = dx / dist;
          const uy = dy / dist;
          a.x -= ux * push;
          a.y -= uy * push;
          b.x += ux * push;
          b.y += uy * push;

          const relSpeed = Math.hypot(a.vx - b.vx, a.vy - b.vy);
          if ((a.driverIsPlayer || b.driverIsPlayer) && relSpeed > 130) {
            this.handleVehicleCrash(a.driverIsPlayer ? a : b, relSpeed * 0.7);
            if (a.isPolice || b.isPolice) {
              this.addWantedHeat(24);
            }
          }
          a.vx *= 0.65;
          a.vy *= 0.65;
          b.vx *= 0.65;
          b.vy *= 0.65;
        }
      }
    }
  }

  private handleVehicleCrash(v: VehicleEntity, impactSpeed: number): void {
    const intensity = Math.min(1.5, impactSpeed / 260);
    this.audio.playCrash(intensity);
    this.cam.shake = Math.max(this.cam.shake, 5 + intensity * 7);
    if (impactSpeed > 250) {
      this.hitstopTimer = 0.035;
    }
    this.spawnBurst(v.x, v.y, '#ff9e3d', 8, 140);
    v.hp = Math.max(10, v.hp - intensity * 9);
    v.hitFlash = 0.12;
  }

  private updateAmbientTraffic(dt: number): void {
    this.trafficSpawnTimer -= dt;
    // Despawn far-away ambient traffic & civilians (GDD Rule 2: camera ring)
    this.vehicles = this.vehicles.filter((v) => {
      if (!v.isTraffic) return true;
      return Math.hypot(v.x - this.cam.x, v.y - this.cam.y) < 1350;
    });
    this.npcs = this.npcs.filter((n) => {
      if (n.role !== 'civilian') return true;
      return Math.hypot(n.x - this.cam.x, n.y - this.cam.y) < 1150;
    });

    if (this.trafficSpawnTimer > 0) return;
    this.trafficSpawnTimer = 0.9;

    // Maintain ~9 ambient vehicles near camera ring
    const trafficCount = this.vehicles.filter((v) => v.isTraffic).length;
    if (trafficCount < 9) {
      const road = ROADS[Math.floor(Math.random() * (ROADS.length - 1))];
      const rx = road.orientation === 'h'
        ? this.cam.x + (Math.random() < 0.5 ? -680 : 680)
        : road.x + road.w * 0.5 + (Math.random() < 0.5 ? -22 : 22);
      const ry = road.orientation === 'v'
        ? this.cam.y + (Math.random() < 0.5 ? -520 : 520)
        : road.y + road.h * 0.5 + (Math.random() < 0.5 ? -22 : 22);

      if (rx > 240 && rx < BAY_EAST_X - 80 && ry > 280 && ry < SEA_START_Y - 40) {
        const pool: VehicleKind[] = ['auto_rickshaw', 'auto_rickshaw', 'taxi', 'rusty_sedan', 'scooter', 'sports_coupe'];
        const kind = pool[Math.floor(Math.random() * pool.length)];
        const v = this.spawnVehicle(kind, rx, ry, 0, true);
        v.aiLaneDir = road.orientation === 'h' ? (Math.random() < 0.5 ? 0 : 2) : Math.random() < 0.5 ? 1 : 3;
      }
    }

    // Maintain ~14 pedestrians with colourful monsoon umbrellas on sidewalks near camera
    const civCount = this.npcs.filter((n) => n.role === 'civilian').length;
    if (civCount < 14) {
      const a = Math.random() * Math.PI * 2;
      const dist = 420 + Math.random() * 280;
      const px = this.cam.x + Math.cos(a) * dist;
      const py = this.cam.y + Math.sin(a) * dist;
      if (
        px > 260 &&
        px < BAY_EAST_X - 60 &&
        py > 280 &&
        py < SEA_START_Y - 40 &&
        !this.collidesBuilding(px, py, 16)
      ) {
        const umbrellaColors = ['#ff2e88', '#00e5ff', '#ffd166', '#ff9e3d', '#a855f7', '#38bdf8'];
        const shirtColors = ['#94a3b8', '#cbd5e1', '#f59e0b', '#ec4899', '#22d3ee'];
        this.npcs.push({
          id: this.nextEntityId++,
          x: px,
          y: py,
          vx: 0,
          vy: 0,
          angle: Math.random() * Math.PI * 2,
          hp: 30,
          maxHp: 30,
          role: 'civilian',
          shirtColor: shirtColors[Math.floor(Math.random() * shirtColors.length)],
          hasUmbrella: Math.random() < 0.72,
          umbrellaColor: umbrellaColors[Math.floor(Math.random() * umbrellaColors.length)],
          weapon: 'fists',
          fireCooldown: 1,
          aiTimer: Math.random() * 0.5,
          windupTimer: 0,
          hitFlash: 0,
          targetX: px + (Math.random() - 0.5) * 260,
          targetY: py + (Math.random() - 0.5) * 260,
        });
      }
    }
  }

  private updateNpcs(dt: number): void {
    for (const npc of this.npcs) {
      npc.hitFlash = Math.max(0, npc.hitFlash - dt);
      npc.fireCooldown = Math.max(0, npc.fireCooldown - dt);
      npc.aiTimer -= dt;

      if (npc.role === 'civilian') {
        if (npc.aiTimer <= 0) {
          npc.aiTimer = 0.4 + Math.random() * 0.4;
          const dx = npc.targetX - npc.x;
          const dy = npc.targetY - npc.y;
          if (Math.hypot(dx, dy) < 24) {
            npc.targetX = npc.x + (Math.random() - 0.5) * 260;
            npc.targetY = npc.y + (Math.random() - 0.5) * 260;
          }
          const a = Math.atan2(npc.targetY - npc.y, npc.targetX - npc.x);
          npc.angle = a;
          npc.vx = Math.cos(a) * 44;
          npc.vy = Math.sin(a) * 44;
        }
      } else if (npc.role === 'ally') {
        // Follow player & shoot nearest hostile
        const nearestEnemy = this.findNearestHostile(npc.x, npc.y, 440);
        if (nearestEnemy) {
          const dx = nearestEnemy.x - npc.x;
          const dy = nearestEnemy.y - npc.y;
          const dist = Math.hypot(dx, dy);
          npc.angle = Math.atan2(dy, dx);
          if (dist > 170) {
            npc.vx = (dx / dist) * 105;
            npc.vy = (dy / dist) * 105;
          } else {
            npc.vx = 0;
            npc.vy = 0;
          }
          if (npc.fireCooldown <= 0 && dist < 360) {
            npc.fireCooldown = 0.55;
            this.fireNpcBullet(npc, true);
          }
        } else {
          const dx = this.player.x - npc.x;
          const dy = this.player.y - npc.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 85) {
            npc.angle = Math.atan2(dy, dx);
            npc.vx = (dx / dist) * 120;
            npc.vy = (dy / dist) * 120;
          } else {
            npc.vx = 0;
            npc.vy = 0;
          }
        }
      } else {
        // Hostile: enemy, police, or boss
        const dx = this.player.x - npc.x;
        const dy = this.player.y - npc.y;
        const dist = Math.hypot(dx, dy);
        const engageRange = npc.role === 'boss' ? 520 : 420;

        if (dist < engageRange) {
          npc.angle = Math.atan2(dy, dx);
          const isMelee = WEAPONS[npc.weapon].isMelee;
          const desiredDist = isMelee ? 28 : npc.role === 'boss' ? 165 : 155;

          if (dist > desiredDist) {
            const spd = npc.role === 'boss' ? 128 : npc.role === 'police' ? 118 : 102;
            npc.vx = (dx / dist) * spd;
            npc.vy = (dy / dist) * spd;
          } else {
            // Subtle strafing
            const strafe = Math.sin(this.worldTime * 2.4 + npc.id) * 55;
            npc.vx = -Math.sin(npc.angle) * strafe;
            npc.vy = Math.cos(npc.angle) * strafe;
          }

          // Visible windup telegraph for Boss & Police bursts
          if (npc.fireCooldown <= 0) {
            if (npc.role === 'boss' && npc.windupTimer <= 0) {
              npc.windupTimer = 0.45; // golden telegraph ring before 3-shot fan!
            } else if (npc.windupTimer > 0) {
              npc.windupTimer -= dt;
              if (npc.windupTimer <= 0) {
                // Fire 3-round fan
                for (const offset of [-0.18, 0, 0.18]) {
                  this.fireNpcBullet(npc, false, offset);
                }
                npc.fireCooldown = 1.05;
              }
            } else if (isMelee && dist < 44) {
              npc.fireCooldown = 0.85;
              this.damagePlayer(10);
            } else if (!isMelee && dist < 360) {
              npc.fireCooldown = npc.role === 'police' ? 0.9 : 1.05;
              this.fireNpcBullet(npc, false);
            }
          }
        } else {
          npc.vx *= 0.85;
          npc.vy *= 0.85;
        }
      }

      const nx = npc.x + npc.vx * dt;
      const ny = npc.y + npc.vy * dt;
      if (!this.isBlockedForFoot(nx, npc.y, 11)) npc.x = nx;
      if (!this.isBlockedForFoot(npc.x, ny, 11)) npc.y = ny;
    }
  }

  private findNearestHostile(x: number, y: number, maxRange: number): NpcEntity | null {
    let best: NpcEntity | null = null;
    let bestD = maxRange;
    for (const n of this.npcs) {
      if (n.role === 'enemy' || n.role === 'boss') {
        const d = Math.hypot(n.x - x, n.y - y);
        if (d < bestD) {
          bestD = d;
          best = n;
        }
      }
    }
    return best;
  }

  private fireNpcBullet(npc: NpcEntity, friendly: boolean, angleOffset = 0): void {
    const a = npc.angle + angleOffset + (Math.random() - 0.5) * 0.12;
    const speed = 520;
    this.bullets.push({
      x: npc.x + Math.cos(a) * 14,
      y: npc.y + Math.sin(a) * 14,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      damage: npc.role === 'boss' ? 12 : 8,
      fromPlayerOrAlly: friendly,
      life: 0.72,
      color: friendly ? '#10b981' : npc.role === 'boss' ? '#ffd166' : '#ff3b5c',
    });
    this.audio.playGunshot(npc.weapon === 'smg');
  }

  private updateBullets(dt: number): void {
    const surviving: BulletEntity[] = [];
    for (const b of this.bullets) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0) continue;

      if (this.collidesBuilding(b.x, b.y, 3)) {
        this.spawnBurst(b.x, b.y, '#ff9e3d', 4, 80);
        continue;
      }

      let hit = false;
      if (b.fromPlayerOrAlly) {
        for (const npc of this.npcs) {
          if (npc.role === 'ally') continue;
          if (Math.hypot(npc.x - b.x, npc.y - b.y) < 16) {
            this.damageNpc(npc, b.damage, true);
            hit = true;
            break;
          }
        }
      } else {
        if (Math.hypot(this.player.x - b.x, this.player.y - b.y) < (this.player.vehicleId !== null ? 24 : 15)) {
          const dmg = this.player.vehicleId !== null ? b.damage * 0.55 : b.damage;
          this.damagePlayer(dmg);
          hit = true;
        }
      }

      if (!hit) surviving.push(b);
    }
    this.bullets = surviving;
  }

  private damageNpc(npc: NpcEntity, dmg: number, byPlayer: boolean): void {
    npc.hp -= dmg;
    npc.hitFlash = 0.14;
    this.audio.playHit();
    this.spawnBurst(npc.x, npc.y, '#ff2e88', 6, 120);

    if (npc.hp <= 0) {
      this.spawnBurst(npc.x, npc.y, npc.role === 'boss' ? '#ffd166' : '#ff9e3d', npc.role === 'boss' ? 28 : 12, 175);
      if (npc.role === 'boss') {
        this.audio.playExplosion();
        this.slowMoTimer = 0.9;
        this.cam.shake = 14;
      }
      if (npc.isMissionTarget) {
        this.missionTargetKilled++;
      }
      if (byPlayer && (npc.role === 'civilian' || npc.role === 'police')) {
        this.addWantedHeat(24);
      }
      if (byPlayer && (npc.role === 'enemy' || npc.role === 'boss')) {
        this.save.cash += npc.role === 'boss' ? 500 : 35;
      }
      this.npcs = this.npcs.filter((n) => n.id !== npc.id);
    }
  }

  private damagePlayer(dmg: number): void {
    this.player.hitFlash = 0.16;
    this.cam.shake = Math.max(this.cam.shake, 4.5);
    this.audio.playHit();
    let remaining = dmg;
    if (this.player.armour > 0) {
      const absorbed = Math.min(this.player.armour, remaining * 0.7);
      this.player.armour -= absorbed;
      remaining -= absorbed;
    }
    this.player.hp = Math.max(0, this.player.hp - remaining);

    if (this.player.hp <= 0) {
      this.audio.playWastedSting();
      this.heldKeys.clear();
      this.mouseDown = false;
      this.mode = 'PAUSED';
      this.callbacks.onPlayerDown('WASTED');
    }
  }

  private updateWantedSystem(dt: number): void {
    if (this.wantedLevel <= 0) {
      // Despawn leftover pursuing police when heat clears
      this.npcs = this.npcs.filter((n) => n.role !== 'police' || n.isMissionTarget);
      return;
    }

    this.sirenTimer -= dt;
    if (this.sirenTimer <= 0) {
      this.sirenTimer = 2.6;
      this.audio.playSirenChirp();
    }

    // Check if any police unit has close visual proximity
    const copClose =
      this.vehicles.some(
        (v) => v.isPolice && !v.driverIsPlayer && Math.hypot(v.x - this.player.x, v.y - this.player.y) < 340
      ) ||
      this.npcs.some(
        (n) => n.role === 'police' && Math.hypot(n.x - this.player.x, n.y - this.player.y) < 320
      );

    // Check if player gets busted (stopped on foot/car right next to a cop for too long)
    const playerSpeed = Math.hypot(this.player.vx, this.player.vy);
    const closestCopOfficer = this.npcs.find(
      (n) => n.role === 'police' && Math.hypot(n.x - this.player.x, n.y - this.player.y) < 34
    );
    if (closestCopOfficer && playerSpeed < 22 && this.player.hp < 25) {
      this.audio.playWastedSting();
      this.mode = 'PAUSED';
      this.callbacks.onPlayerDown('BUSTED');
      return;
    }

    // Cool down when out of immediate sight (unless Mission 25 finale locks heat)
    const lockedFinaleHeat = this.activeMission?.id === 'm25_last_broadcast';
    if (!copClose && !lockedFinaleHeat) {
      this.wantedCooldown -= dt;
      if (this.wantedCooldown <= 0) {
        this.wantedLevel = Math.max(0, this.wantedLevel - 1);
        this.wantedHeat = this.wantedLevel * 20;
        this.wantedCooldown = this.wantedLevel > 0 ? 9 : 0;
        if (this.wantedLevel === 0) {
          this.showToast('Heat Cleared · Police Lost Visual');
        }
      }
    } else {
      this.wantedCooldown = Math.min(18, this.wantedCooldown + dt * 0.45);
    }

    // Spawn pursuing police cruisers & foot officers scaled to wantedLevel
    this.policeSpawnTimer -= dt;
    if (this.policeSpawnTimer <= 0) {
      this.policeSpawnTimer = Math.max(3.2, 7.5 - this.wantedLevel * 0.9);
      const activePoliceCars = this.vehicles.filter(
        (v) => v.isPolice && !v.driverIsPlayer && Math.hypot(v.x - this.player.x, v.y - this.player.y) < 950
      ).length;
      if (activePoliceCars < Math.min(4, this.wantedLevel)) {
        const angle = Math.random() * Math.PI * 2;
        const pos = this.findSafeSpotNear(
          this.player.x + Math.cos(angle) * 580,
          this.player.y + Math.sin(angle) * 480
        );
        this.spawnVehicle('police_cruiser', pos.x, pos.y, angle + Math.PI, false);
      }

      const activeCops = this.npcs.filter((n) => n.role === 'police').length;
      if (activeCops < Math.min(5, this.wantedLevel + 1)) {
        const angle = Math.random() * Math.PI * 2;
        const pos = this.findSafeSpotNear(
          this.player.x + Math.cos(angle) * 430,
          this.player.y + Math.sin(angle) * 380
        );
        this.npcs.push({
          id: this.nextEntityId++,
          x: pos.x,
          y: pos.y,
          vx: 0,
          vy: 0,
          angle: 0,
          hp: 55,
          maxHp: 55,
          role: 'police',
          shirtColor: '#38bdf8',
          hasUmbrella: false,
          umbrellaColor: '#000',
          weapon: 'pistol',
          fireCooldown: 0.9,
          aiTimer: 0.2,
          windupTimer: 0,
          hitFlash: 0,
          targetX: this.player.x,
          targetY: this.player.y,
        });
      }
    }
  }

  private updateCollectiblesAndStunts(_dt: number): void {
    // Film Reels
    for (const reel of FILM_REELS) {
      if (this.save.collectedReels.includes(reel.id)) continue;
      if (Math.hypot(this.player.x - reel.x, this.player.y - reel.y) < 34) {
        this.save = {
          ...this.save,
          collectedReels: [...this.save.collectedReels, reel.id],
          cash: this.save.cash + 250,
        };
        this.audio.playPickup();
        this.spawnBurst(reel.x, reel.y, '#ffd166', 14, 130);
        this.showToast(`Film Reel Found (${this.save.collectedReels.length}/${FILM_REELS.length}) · +₹250`);
        this.callbacks.onSaveChanged({ ...this.save });
      }
    }

    // Stunt Jumps (in a fast vehicle)
    if (this.player.vehicleId !== null) {
      const v = this.vehicles.find((veh) => veh.id === this.player.vehicleId);
      if (v && v.airTimer <= 0 && Math.hypot(v.vx, v.vy) > 220) {
        for (const ramp of STUNT_RAMPS) {
          if (Math.hypot(v.x - ramp.x, v.y - ramp.y) < 36) {
            v.airTimer = 0.85;
            this.slowMoTimer = 0.65;
            this.audio.playStuntWhoosh();
            this.spawnBurst(v.x, v.y, '#00e5ff', 16, 160);
            const firstTime = !this.save.completedJumps.includes(ramp.id);
            if (firstTime) {
              this.save = {
                ...this.save,
                completedJumps: [...this.save.completedJumps, ramp.id],
                cash: this.save.cash + 400,
              };
              this.callbacks.onSaveChanged({ ...this.save });
            }
            this.showToast(
              firstTime
                ? `STUNT JUMP: ${ramp.name} · +₹400`
                : `AIRTIME: ${ramp.name}!`
            );
            break;
          }
        }
      }
    }
  }

  private updateMissionProgress(dt: number): void {
    if (!this.activeMission) return;
    const obj = this.activeMission.objectives[this.objectiveIdx];
    if (!obj) return;

    if (this.missionTimer !== null) {
      this.missionTimer -= dt;
      if (this.missionTimer <= 0) {
        this.missionTimer = null;
        this.audio.playWastedSting();
        this.mode = 'PAUSED';
        this.showToast('Time Expired!');
        this.callbacks.onPlayerDown('WASTED');
        return;
      }
    }

    const lm = LANDMARKS[obj.targetMarker];

    if (obj.type === 'GO_TO' || obj.type === 'DELIVER') {
      if (lm && Math.hypot(this.player.x - lm.x, this.player.y - lm.y) < 78) {
        this.spawnBurst(lm.x, lm.y, '#00e5ff', 14, 120);
        this.completeObjective();
      }
    } else if (obj.type === 'RACE_CHECKPOINTS') {
      const list = obj.waypoints ?? [obj.targetMarker];
      const cpKey = list[this.raceWaypointIdx];
      const cpLm = LANDMARKS[cpKey];
      if (cpLm && Math.hypot(this.player.x - cpLm.x, this.player.y - cpLm.y) < 88) {
        this.audio.playPickup();
        this.spawnBurst(cpLm.x, cpLm.y, '#ff2e88', 14, 140);
        this.raceWaypointIdx++;
        if (this.raceWaypointIdx >= list.length) {
          this.completeObjective();
        } else {
          this.showToast(`Checkpoint ${this.raceWaypointIdx}/${list.length}`);
        }
      }
    } else if (obj.type === 'KILL_TARGET') {
      const remaining = this.npcs.filter((n) => n.isMissionTarget).length;
      if (remaining === 0) {
        this.completeObjective();
      }
    } else if (obj.type === 'ESCAPE_WANTED') {
      if (this.wantedLevel === 0) {
        this.completeObjective();
      }
    } else if (obj.type === 'SURVIVE_TIME') {
      this.surviveTimer -= dt;
      if (this.surviveTimer <= 0) {
        this.completeObjective();
      } else if (Math.random() < dt * 0.45 && this.npcs.filter((n) => n.role === 'enemy').length < 4 && lm) {
        this.spawnMissionEnemies(lm.x, lm.y, 1, obj.enemyGroup ?? 'zafar_gang');
      }
    }
  }

  private updateParticles(dt: number): void {
    const alive: ParticleEntity[] = [];
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      p.life -= dt;
      if (p.life > 0) alive.push(p);
    }
    this.particles = alive;

    // Fade skid marks
    for (const s of this.skids) s.alpha -= dt * 0.08;
    this.skids = this.skids.filter((s) => s.alpha > 0.02);
  }

  private updateRain(dt: number): void {
    const windX = this.settings.rainIntensity === 'storm' ? -220 : -110;
    for (const r of this.raindrops) {
      r.x += windX * dt;
      r.y += r.speed * dt;
      if (r.y > this.viewH + 30) {
        r.y = -20;
        r.x = Math.random() * (this.viewW + 200);
      }
      if (r.x < -40) r.x = this.viewW + 40;
    }
  }

  private addSkid(x1: number, y1: number, x2: number, y2: number): void {
    if (this.skids.length > 260) this.skids.shift();
    this.skids.push({ x1, y1, x2, y2, alpha: 0.48 });
  }

  private spawnParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    color: string,
    life: number
  ): void {
    if (this.particles.length > 220) this.particles.shift();
    this.particles.push({ x, y, vx, vy, size, color, life, maxLife: life });
  }

  private spawnBurst(x: number, y: number, color: string, count: number, speed: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (0.3 + Math.random() * 0.7) * speed;
      this.spawnParticle(x, y, Math.cos(a) * spd, Math.sin(a) * spd, 2 + Math.random() * 3.5, color, 0.25 + Math.random() * 0.35);
    }
  }

  // =========================================================
  // COLLISION HELPERS
  // =========================================================
  private collidesBuilding(x: number, y: number, r: number): boolean {
    for (const b of BUILDINGS) {
      if (x + r > b.x && x - r < b.x + b.w && y + r > b.y && y - r < b.y + b.h) {
        return true;
      }
    }
    return false;
  }

  private isInLighthousePier(x: number, y: number): boolean {
    return x >= 476 && x <= 580 && y >= SEA_START_Y - 30 && y <= 2705;
  }

  private isBlockedForFoot(x: number, y: number, r: number): boolean {
    if (x < 190 || x > BAY_EAST_X - 18 || y < 260) return true;
    if (y > SEA_START_Y - 12 && !this.isInLighthousePier(x, y)) return true;
    if (y > 2700) return true;
    return this.collidesBuilding(x, y, r);
  }

  private isBlockedForVehicle(x: number, y: number, r: number): boolean {
    if (x < 200 || x > BAY_EAST_X - 24 || y < 265) return true;
    if (y > SEA_START_Y - 14 && !this.isInLighthousePier(x, y)) return true;
    if (y > 2685) return true;
    return this.collidesBuilding(x, y, r);
  }

  // =========================================================
  // HUD SNAPSHOT
  // =========================================================
  private getCurrentWaypoint(): { x: number; y: number } | null {
    if (this.activeMission) {
      const obj = this.activeMission.objectives[this.objectiveIdx];
      if (obj) {
        if (obj.type === 'RACE_CHECKPOINTS' && obj.waypoints) {
          const lm = LANDMARKS[obj.waypoints[this.raceWaypointIdx]];
          if (lm) return { x: lm.x, y: lm.y };
        }
        const lm = LANDMARKS[obj.targetMarker];
        if (lm) return { x: lm.x, y: lm.y };
      }
    }
    return this.customWaypoint;
  }

  private emitHud(): void {
    const distId = getDistrictAt(this.player.x, this.player.y);
    const activeVeh =
      this.player.vehicleId !== null
        ? this.vehicles.find((v) => v.id === this.player.vehicleId) ?? null
        : null;

    // Context prompt (Enter car or Interact)
    let nearbyPrompt: string | null = null;
    if (this.activeMission) {
      const obj = this.activeMission.objectives[this.objectiveIdx];
      if (obj && obj.type === 'INTERACT') {
        const lm = LANDMARKS[obj.targetMarker];
        if (lm && Math.hypot(this.player.x - lm.x, this.player.y - lm.y) < 110) {
          nearbyPrompt = `Press F to interact · ${lm.name}`;
        }
      }
    }
    if (!nearbyPrompt && this.player.vehicleId === null) {
      const nearVeh = this.vehicles.find((v) => Math.hypot(v.x - this.player.x, v.y - this.player.y) < 76);
      if (nearVeh) {
        nearbyPrompt = `Press F to drive ${VEHICLE_SPECS[nearVeh.kind].name}`;
      }
    } else if (!nearbyPrompt && activeVeh) {
      nearbyPrompt = 'Space Drift · H Horn · F Exit Vehicle';
    }

    const obj = this.activeMission?.objectives[this.objectiveIdx] ?? null;
    let objProgress: string | null = null;
    if (obj) {
      if (obj.type === 'KILL_TARGET') {
        const left = this.npcs.filter((n) => n.isMissionTarget).length;
        objProgress = `${this.missionTargetKillCount - left}/${this.missionTargetKillCount} Targets`;
      } else if (obj.type === 'SURVIVE_TIME') {
        objProgress = `${Math.ceil(Math.max(0, this.surviveTimer))}s remaining`;
      } else if (obj.type === 'RACE_CHECKPOINTS' && obj.waypoints) {
        objProgress = `Checkpoint ${this.raceWaypointIdx + 1}/${obj.waypoints.length}`;
      } else if (obj.type === 'ESCAPE_WANTED') {
        objProgress = this.wantedLevel > 0 ? `Lose ${this.wantedLevel}★ Heat` : 'Clear!';
      }
    }

    const wp = this.getCurrentWaypoint();
    const blips: HudSnapshot['minimapBlips'] = [];
    for (const n of this.npcs) {
      if (n.role === 'enemy' || n.role === 'boss') blips.push({ x: n.x, y: n.y, kind: 'enemy' });
      else if (n.role === 'police') blips.push({ x: n.x, y: n.y, kind: 'police' });
      else if (n.role === 'ally') blips.push({ x: n.x, y: n.y, kind: 'ally' });
    }
    for (const v of this.vehicles) {
      if (v.isPolice && !v.driverIsPlayer && this.wantedLevel > 0) {
        blips.push({ x: v.x, y: v.y, kind: 'police' });
      }
    }
    for (const r of FILM_REELS) {
      if (!this.save.collectedReels.includes(r.id)) {
        blips.push({ x: r.x, y: r.y, kind: 'reel' });
      }
    }

    const boss = this.npcs.find((n) => n.role === 'boss');

    this.callbacks.onHudUpdate({
      health: Math.round(this.player.hp),
      maxHealth: this.player.maxHp,
      armour: Math.round(this.player.armour),
      maxArmour: this.player.maxArmour,
      cash: this.save.cash,
      wantedLevel: this.wantedLevel,
      wantedCooldownPct: this.wantedLevel > 0 ? Math.min(1, this.wantedCooldown / 18) : 0,
      weapon: this.player.weapon,
      unlockedWeapons: this.save.unlockedWeapons,
      district: distId,
      districtLabel: DISTRICT_LABELS[distId],
      inVehicle: activeVeh !== null,
      vehicleName: activeVeh ? VEHICLE_SPECS[activeVeh.kind].name : '',
      vehicleSpeedKmh: activeVeh ? Math.round(Math.hypot(activeVeh.vx, activeVeh.vy) * 0.28) : 0,
      vehicleHpPct: activeVeh ? Math.round((activeVeh.hp / activeVeh.maxHp) * 100) : 100,
      nearbyPrompt,
      activeMissionTitle: this.activeMission ? this.activeMission.title : null,
      activeMissionAct: this.activeMission ? this.activeMission.act : 0,
      objectiveText: obj ? obj.text : null,
      objectiveProgress: objProgress,
      timerSeconds: this.missionTimer !== null ? Math.ceil(Math.max(0, this.missionTimer)) : null,
      radioStation: RADIO_STATIONS[this.radioIndex],
      radioPopupTimer: this.radioPopupTimer,
      playerX: this.player.x,
      playerY: this.player.y,
      playerAngle: this.player.angle,
      waypointX: wp?.x ?? null,
      waypointY: wp?.y ?? null,
      customWaypoint: this.customWaypoint,
      minimapBlips: blips,
      reelsCount: this.save.collectedReels.length,
      totalReels: FILM_REELS.length,
      jumpsCount: this.save.completedJumps.length,
      totalJumps: STUNT_RAMPS.length,
      toastText: this.toastText,
      bossHpPct: boss ? Math.max(0, Math.round((boss.hp / boss.maxHp) * 100)) : null,
      bossName: boss?.name ?? null,
    });
  }

  // =========================================================
  // RENDERER — "NEON MONSOON 1987"
  // =========================================================
  private render(): void {
    const ctx = this.ctx;
    const w = this.viewW;
    const h = this.viewH;

    // Base sea/ground fill
    ctx.fillStyle = '#07141f';
    ctx.fillRect(0, 0, w, h);

    const shakeX = this.cam.shake > 0 ? (Math.random() - 0.5) * this.cam.shake * 2 : 0;
    const shakeY = this.cam.shake > 0 ? (Math.random() - 0.5) * this.cam.shake * 2 : 0;
    const camLeft = this.cam.x - w / 2 + shakeX;
    const camTop = this.cam.y - h / 2 + shakeY;

    ctx.save();
    ctx.translate(-camLeft, -camTop);

    // 1. Marina Bay Water & Animated Monsoon Waves
    this.renderBayAndCoast(ctx, camLeft, camTop, w, h);

    // 2. City Pavement & District Ground Tint
    ctx.fillStyle = '#0e1924';
    ctx.fillRect(180, 250, BAY_EAST_X - 180, SEA_START_Y - 250);

    // Subtle district ground accents
    ctx.fillStyle = 'rgba(255, 46, 136, 0.04)';
    ctx.fillRect(1940, 250, 1480, 1140); // Film Street neon glow tint
    ctx.fillStyle = 'rgba(255, 158, 61, 0.035)';
    ctx.fillRect(180, 250, 1760, 1140); // Old Town warm tint

    // 3. Wet Asphalt Roads, Lane Markings & Specular Puddle Reflections
    this.renderRoads(ctx, camLeft, camTop, w, h);

    // 4. Skid Marks
    ctx.lineWidth = 3;
    for (const s of this.skids) {
      ctx.strokeStyle = `rgba(4, 8, 12, ${s.alpha})`;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();
    }

    // 5. Stunt Ramps & Hidden Film Reels
    this.renderStuntRampsAndReels(ctx);

    // 6. Active Objective Beacon Zone
    this.renderObjectiveMarker(ctx);

    // 7. Vehicles
    for (const v of this.vehicles) {
      if (v.x < camLeft - 120 || v.x > camLeft + w + 120 || v.y < camTop - 120 || v.y > camTop + h + 120) {
        continue;
      }
      this.renderVehicle(ctx, v);
    }

    // 8. NPCs & Player (when on foot)
    for (const npc of this.npcs) {
      if (npc.x < camLeft - 60 || npc.x > camLeft + w + 60 || npc.y < camTop - 60 || npc.y > camTop + h + 60) {
        continue;
      }
      this.renderNpc(ctx, npc);
    }
    if (this.mode !== 'TITLE_DEMO' && this.player.vehicleId === null) {
      this.renderPlayer(ctx);
    }

    // 9. Bullets & Particles
    for (const b of this.bullets) {
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - b.vx * 0.025, b.y - b.vy * 0.025);
      ctx.stroke();
    }
    for (const p of this.particles) {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 10. Buildings (with extruded walls, neon signs, film posters, tea stalls)
    for (const b of BUILDINGS) {
      if (b.x + b.w < camLeft - 80 || b.x > camLeft + w + 80 || b.y + b.h < camTop - 80 || b.y > camTop + h + 80) {
        continue;
      }
      this.renderBuilding(ctx, b);
    }

    // 11. Laundry Lines (Old Town) & Coastal Palm Trees (Marina Hills) & Lighthouse Tower
    this.renderCityDetails(ctx);

    // 12. Dynamic Lighting Pools (Street Lamps, Neon Bloom, Car Headlights, Lighthouse Sweeping Beam)
    this.renderLightingLayer(ctx, camLeft, camTop, w, h);

    // 13. Player Waypoint Arrow (floating ring around player)
    if (this.mode === 'PLAYING') {
      this.renderWaypointArrow(ctx);
    }

    ctx.restore();

    // 14. Time-of-Day CanvasModulate Tint (Night / Dawn / Storm / Sunrise)
    if (this.timeOfDay === 'dawn') {
      ctx.fillStyle = 'rgba(72, 34, 88, 0.16)';
      ctx.fillRect(0, 0, w, h);
    } else if (this.timeOfDay === 'monsoon_storm') {
      ctx.fillStyle = 'rgba(4, 18, 32, 0.24)';
      ctx.fillRect(0, 0, w, h);
    } else if (this.timeOfDay === 'sunrise') {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, 'rgba(255, 110, 64, 0.22)');
      grad.addColorStop(1, 'rgba(255, 209, 102, 0.12)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    // 15. Screen-space Monsoon Rain Streaks
    this.renderRain(ctx);

    // 16. Aim Reticle (when playing on foot)
    if (this.mode === 'PLAYING' && this.player.vehicleId === null && (this.mouseScreenX > 0 || this.mouseScreenY > 0)) {
      this.renderReticle(ctx, this.mouseScreenX, this.mouseScreenY);
    }
  }

  private renderBayAndCoast(
    ctx: CanvasRenderingContext2D,
    camLeft: number,
    camTop: number,
    w: number,
    h: number
  ): void {
    // Deep teal Marina Bay water
    const waterGrad = ctx.createLinearGradient(0, SEA_START_Y, 0, WORLD_HEIGHT);
    waterGrad.addColorStop(0, '#092230');
    waterGrad.addColorStop(1, '#04101a');
    ctx.fillStyle = waterGrad;
    ctx.fillRect(0, SEA_START_Y - 12, WORLD_WIDTH, WORLD_HEIGHT - SEA_START_Y + 200);
    ctx.fillRect(BAY_EAST_X, 0, WORLD_WIDTH - BAY_EAST_X + 200, WORLD_HEIGHT);

    // Animated moonlit/neon wave shimmer lines
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.14)';
    ctx.lineWidth = 2;
    const startY = Math.max(SEA_START_Y + 20, Math.floor(camTop / 42) * 42);
    const endY = Math.min(WORLD_HEIGHT, camTop + h + 40);
    for (let y = startY; y < endY; y += 42) {
      const startX = Math.max(100, Math.floor(camLeft / 140) * 140);
      const endX = Math.min(WORLD_WIDTH, camLeft + w + 140);
      for (let x = startX; x < endX; x += 140) {
        const wave = Math.sin(this.worldTime * 1.8 + x * 0.015 + y * 0.02) * 12;
        ctx.beginPath();
        ctx.moveTo(x + wave, y);
        ctx.lineTo(x + 48 + wave, y);
        ctx.stroke();
      }
    }

    // Sea-wall concrete promenade edge
    ctx.fillStyle = '#253947';
    ctx.fillRect(180, SEA_START_Y - 14, BAY_EAST_X - 180, 18);
    ctx.fillStyle = '#385263';
    ctx.fillRect(180, SEA_START_Y - 14, BAY_EAST_X - 180, 4);
  }

  private renderRoads(
    ctx: CanvasRenderingContext2D,
    camLeft: number,
    camTop: number,
    w: number,
    h: number
  ): void {
    // Wet asphalt base
    for (const r of ROADS) {
      if (r.x + r.w < camLeft - 40 || r.x > camLeft + w + 40 || r.y + r.h < camTop - 40 || r.y > camTop + h + 40) {
        continue;
      }
      // Sidewalk border
      ctx.fillStyle = '#1b2a36';
      ctx.fillRect(r.x - 10, r.y - 10, r.w + 20, r.h + 20);
      // Wet road surface
      ctx.fillStyle = '#101822';
      ctx.fillRect(r.x, r.y, r.w, r.h);

      // Subtle wet monsoon sheen strips
      ctx.fillStyle = 'rgba(0, 229, 255, 0.035)';
      ctx.fillRect(r.x + 8, r.y + 8, r.w - 16, r.h - 16);

      // Dashed amber center lane lines
      ctx.strokeStyle = 'rgba(255, 190, 85, 0.34)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([20, 24]);
      ctx.beginPath();
      if (r.orientation === 'h') {
        ctx.moveTo(r.x + 12, r.y + r.h / 2);
        ctx.lineTo(r.x + r.w - 12, r.y + r.h / 2);
      } else {
        ctx.moveTo(r.x + r.w / 2, r.y + 12);
        ctx.lineTo(r.x + r.w / 2, r.y + r.h - 12);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  private renderStuntRampsAndReels(ctx: CanvasRenderingContext2D): void {
    // Stunt ramps with chevron stripes
    for (const ramp of STUNT_RAMPS) {
      const done = this.save.completedJumps.includes(ramp.id);
      ctx.save();
      ctx.translate(ramp.x, ramp.y);
      ctx.rotate(ramp.angle);
      ctx.fillStyle = done ? '#1a3a45' : '#2c2218';
      ctx.fillRect(-ramp.length / 2, -ramp.width / 2, ramp.length, ramp.width);
      ctx.strokeStyle = done ? '#00e5ff' : '#ffd166';
      ctx.lineWidth = 2;
      ctx.strokeRect(-ramp.length / 2, -ramp.width / 2, ramp.length, ramp.width);
      // Directional chevrons
      for (let x = -14; x <= 14; x += 14) {
        ctx.beginPath();
        ctx.moveTo(x - 5, -10);
        ctx.lineTo(x + 4, 0);
        ctx.lineTo(x - 5, 10);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Collectible Golden Film Reels
    for (const reel of FILM_REELS) {
      if (this.save.collectedReels.includes(reel.id)) continue;
      const pulse = 1 + Math.sin(this.worldTime * 5 + reel.x) * 0.14;
      ctx.save();
      ctx.translate(reel.x, reel.y);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = 'rgba(255, 209, 102, 0.22)';
      ctx.beginPath();
      ctx.arc(0, 0, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0c1824';
      ctx.beginPath();
      ctx.arc(0, 0, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private renderObjectiveMarker(ctx: CanvasRenderingContext2D): void {
    const wp = this.getCurrentWaypoint();
    if (!wp) return;
    const isCustom = !this.activeMission && this.customWaypoint !== null;
    const pulse = (this.worldTime * 2.2) % 1;
    const color = isCustom ? '#ffd166' : '#00e5ff';

    ctx.save();
    ctx.translate(wp.x, wp.y);

    // Expanding radar ring
    ctx.strokeStyle = color;
    ctx.globalAlpha = 1 - pulse;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 22 + pulse * 42, 0, Math.PI * 2);
    ctx.stroke();

    // Solid glowing target circle
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, 34, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 0.95;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  private renderVehicle(ctx: CanvasRenderingContext2D, v: VehicleEntity): void {
    const spec = VEHICLE_SPECS[v.kind];
    const scale = v.airTimer > 0 ? 1 + Math.sin((v.airTimer / 0.85) * Math.PI) * 0.34 : 1;

    ctx.save();
    ctx.translate(v.x, v.y);
    ctx.rotate(v.angle);

    // Drop shadow (offset further when airborne on stunt jump)
    const shadowOff = v.airTimer > 0 ? 14 : 4;
    ctx.fillStyle = 'rgba(2, 6, 12, 0.55)';
    ctx.fillRect(-spec.length / 2 + shadowOff, -spec.width / 2 + shadowOff, spec.length, spec.width);

    ctx.scale(scale, scale);

    // Auto-rickshaw distinctive 3-wheel triangular nose + yellow/black livery
    if (v.kind === 'auto_rickshaw') {
      ctx.fillStyle = v.hitFlash > 0 ? '#ffffff' : spec.accentColor;
      ctx.beginPath();
      ctx.roundRect(-spec.length / 2, -spec.width / 2, spec.length * 0.72, spec.width, 4);
      ctx.fill();
      ctx.fillStyle = spec.primaryColor;
      ctx.fillRect(-spec.length / 2 + 2, -spec.width / 2 + 2, spec.length * 0.52, spec.width - 4);
      // Tapered nose
      ctx.fillStyle = spec.accentColor;
      ctx.beginPath();
      ctx.moveTo(spec.length * 0.2, -spec.width / 2 + 3);
      ctx.lineTo(spec.length / 2, -4);
      ctx.lineTo(spec.length / 2, 4);
      ctx.lineTo(spec.length * 0.2, spec.width / 2 - 3);
      ctx.closePath();
      ctx.fill();
    } else if (v.kind === 'scooter') {
      ctx.fillStyle = v.hitFlash > 0 ? '#ffffff' : spec.primaryColor;
      ctx.beginPath();
      ctx.roundRect(-spec.length / 2, -spec.width / 2, spec.length, spec.width, 6);
      ctx.fill();
      ctx.fillStyle = spec.accentColor;
      ctx.fillRect(-10, -5, 12, 10); // hot tiffin box on back!
    } else {
      // Cars, Taxis, Police, Sports Coupe, Gold Truck, Armoured Van
      ctx.fillStyle = v.hitFlash > 0 ? '#ffffff' : spec.primaryColor;
      ctx.beginPath();
      ctx.roundRect(-spec.length / 2, -spec.width / 2, spec.length, spec.width, 5);
      ctx.fill();

      // Cabin / Roof
      ctx.fillStyle = spec.accentColor;
      ctx.beginPath();
      ctx.roundRect(-spec.length * 0.26, -spec.width * 0.36, spec.length * 0.48, spec.width * 0.72, 3);
      ctx.fill();

      // Windshield
      ctx.fillStyle = '#091826';
      ctx.fillRect(spec.length * 0.14, -spec.width * 0.34, spec.length * 0.14, spec.width * 0.68);
      // Rear glass
      ctx.fillRect(-spec.length * 0.34, -spec.width * 0.32, spec.length * 0.1, spec.width * 0.64);

      // Police roof lightbar flashing red & blue
      if (v.isPolice) {
        const redOn = Math.sin(v.sirenPhase) > 0;
        ctx.fillStyle = redOn ? '#ff2a55' : '#29b6f6';
        ctx.fillRect(-4, -spec.width * 0.32, 6, spec.width * 0.3);
        ctx.fillStyle = redOn ? '#29b6f6' : '#ff2a55';
        ctx.fillRect(-4, 2, 6, spec.width * 0.3);
      }

      // Sports coupe neon racing stripes
      if (v.kind === 'sports_coupe') {
        ctx.fillStyle = '#00e5ff';
        ctx.fillRect(-spec.length / 2 + 4, -2.5, spec.length - 8, 5);
      }
    }

    // Taillights
    ctx.fillStyle = '#ff2a4b';
    ctx.fillRect(-spec.length / 2, -spec.width * 0.36, 3, 5);
    ctx.fillRect(-spec.length / 2, spec.width * 0.36 - 5, 3, 5);

    // Headlight bulbs
    ctx.fillStyle = '#fff5cc';
    ctx.fillRect(spec.length / 2 - 3, -spec.width * 0.34, 3, 5);
    ctx.fillRect(spec.length / 2 - 3, spec.width * 0.34 - 5, 3, 5);

    ctx.restore();
  }

  private renderNpc(ctx: CanvasRenderingContext2D, npc: NpcEntity): void {
    ctx.save();
    ctx.translate(npc.x, npc.y);

    // Boss telegraph windup ring
    if (npc.role === 'boss' && npc.windupTimer > 0) {
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 22 + npc.windupTimer * 24, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Ally/Hostile subtle ground indicator ring
    if (npc.role === 'enemy' || npc.role === 'boss') {
      ctx.strokeStyle = npc.role === 'boss' ? '#ffd166' : 'rgba(255, 59, 92, 0.7)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, npc.role === 'boss' ? 18 : 13, 0, Math.PI * 2);
      ctx.stroke();
    } else if (npc.role === 'ally') {
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 13, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.rotate(npc.angle);

    // Shoulders
    ctx.fillStyle = npc.hitFlash > 0 ? '#ffffff' : npc.shirtColor;
    ctx.beginPath();
    ctx.roundRect(-7, -10, 14, 20, 5);
    ctx.fill();

    // Head
    ctx.fillStyle = '#d9a17c';
    ctx.beginPath();
    ctx.arc(1, 0, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#141118';
    ctx.beginPath();
    ctx.arc(-1, 0, 5.5, Math.PI * 0.5, Math.PI * 1.5);
    ctx.fill();

    // Weapon in hand for hostiles/allies
    if (npc.role !== 'civilian') {
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(5, 3, 10, 3);
    }

    // Monsoon umbrella for pedestrians
    if (npc.hasUmbrella) {
      ctx.fillStyle = npc.umbrellaColor;
      ctx.globalAlpha = 0.86;
      ctx.beginPath();
      ctx.arc(0, 0, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  private renderPlayer(ctx: CanvasRenderingContext2D): void {
    const p = this.player;
    ctx.save();
    ctx.translate(p.x, p.y);

    // Subtle cyan player locator ring
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.55)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.stroke();

    ctx.rotate(p.angle);

    // Melee swing arc visual
    if (p.meleeSwingTimer > 0) {
      ctx.strokeStyle = p.weapon === 'pipe' ? '#ff9e3d' : '#ffd166';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(6, 0, p.weapon === 'pipe' ? 32 : 22, -0.85, 0.85);
      ctx.stroke();
    }

    // Kai's signature 1987 teal-charcoal jacket
    ctx.fillStyle = p.hitFlash > 0 ? '#ffffff' : '#0f9bb5';
    ctx.beginPath();
    ctx.roundRect(-8, -11, 16, 22, 6);
    ctx.fill();
    ctx.strokeStyle = '#07222b';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Head & hair
    ctx.fillStyle = '#d49a74';
    ctx.beginPath();
    ctx.arc(1, 0, 6.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0b0e14';
    ctx.beginPath();
    ctx.arc(-1, 0, 5.8, Math.PI * 0.48, Math.PI * 1.52);
    ctx.fill();

    // Equipped weapon sprite
    if (p.weapon === 'pipe') {
      ctx.fillStyle = '#ff9e3d';
      ctx.fillRect(5, 5, 16, 3.5);
    } else if (p.weapon === 'pistol') {
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(6, 4, 11, 3.2);
    } else if (p.weapon === 'smg') {
      ctx.fillStyle = '#ff2e88';
      ctx.fillRect(5, 3, 16, 4.2);
    }

    ctx.restore();
  }

  private renderBuilding(ctx: CanvasRenderingContext2D, b: BuildingRect): void {
    // 2.5D south-facing facade shadow
    ctx.fillStyle = 'rgba(2, 6, 12, 0.55)';
    ctx.fillRect(b.x + 10, b.y + 12, b.w, b.h);

    // Wall base
    ctx.fillStyle = b.wallColor;
    ctx.fillRect(b.x, b.y, b.w, b.h);

    // Raised roof plate
    const off = b.heightOffset * 0.45;
    ctx.fillStyle = b.roofColor;
    ctx.fillRect(b.x, b.y - off, b.w, b.h - off * 0.4);

    // Roof parapet trim
    ctx.strokeStyle = 'rgba(130, 175, 200, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(b.x + 2, b.y - off + 2, b.w - 4, b.h - off * 0.4 - 4);

    // Rooftop details (water tank + AC units)
    ctx.fillStyle = 'rgba(12, 24, 36, 0.72)';
    ctx.fillRect(b.x + 16, b.y - off + 14, 34, 24);
    ctx.fillStyle = 'rgba(0, 229, 255, 0.12)';
    ctx.beginPath();
    ctx.arc(b.x + b.w - 28, b.y - off + 28, 12, 0, Math.PI * 2);
    ctx.fill();

    // Hand-painted 1987 Indian film posters along bottom wall (Film Street & Old Town)
    if (b.hasPosters) {
      const posterColors = ['#ff2e88', '#ffd166', '#00e5ff', '#ff6b35'];
      for (let px = b.x + 18; px < b.x + b.w - 36; px += 46) {
        ctx.fillStyle = posterColors[Math.floor(px) % posterColors.length];
        ctx.fillRect(px, b.y + b.h - 9, 28, 8);
      }
    }

    // Tea stall warm glowing awning
    if (b.isTeaStall) {
      ctx.fillStyle = '#ff9e3d';
      ctx.fillRect(b.x + 12, b.y + b.h - 6, Math.min(72, b.w - 24), 6);
    }

    // Roof landmark label
    if (b.label) {
      ctx.fillStyle = 'rgba(220, 240, 250, 0.42)';
      ctx.font = '700 11px "Silkscreen", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(b.label, b.x + b.w / 2, b.y - off + b.h * 0.48);
    }

    // Dual-script hanging neon sign + wet-asphalt reflection underneath!
    if (b.neonSign) {
      const sign = b.neonSign;
      const sx =
        sign.side === 'left'
          ? b.x - 6
          : sign.side === 'right'
            ? b.x + b.w + 6
            : b.x + b.w / 2;
      const sy =
        sign.side === 'top'
          ? b.y - off - 6
          : sign.side === 'bottom'
            ? b.y + b.h + 4
            : b.y + b.h / 2;

      // Wet-road shimmer reflection below sign
      const reflGrad = ctx.createRadialGradient(sx, sy + 24, 4, sx, sy + 24, 72);
      reflGrad.addColorStop(0, `${sign.color}36`);
      reflGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = reflGrad;
      ctx.beginPath();
      ctx.arc(sx, sy + 24, 72, 0, Math.PI * 2);
      ctx.fill();

      // Sign plaque
      ctx.save();
      ctx.font = '700 10px "Silkscreen", monospace';
      const tw = ctx.measureText(sign.text).width + 18;
      ctx.fillStyle = '#08111a';
      ctx.strokeStyle = sign.color;
      ctx.lineWidth = 1.6;
      ctx.fillRect(sx - tw / 2, sy - 11, tw, sign.subText ? 26 : 18);
      ctx.strokeRect(sx - tw / 2, sy - 11, tw, sign.subText ? 26 : 18);

      ctx.fillStyle = sign.color;
      ctx.textAlign = 'center';
      ctx.fillText(sign.text, sx, sy + 1);
      if (sign.subText) {
        ctx.font = '600 9px "Plus Jakarta Sans", sans-serif';
        ctx.fillStyle = '#eef6f8';
        ctx.fillText(sign.subText, sx, sy + 12);
      }
      ctx.restore();
    }
  }

  private renderCityDetails(ctx: CanvasRenderingContext2D): void {
    // Old Town laundry lines swaying gently in monsoon wind
    ctx.strokeStyle = 'rgba(200, 220, 230, 0.35)';
    ctx.lineWidth = 1;
    const clothColors = ['#ff2e88', '#ffd166', '#00e5ff', '#f8fafc', '#ff9e3d'];
    for (const line of LAUNDRY_LINES) {
      ctx.beginPath();
      ctx.moveTo(line.x1, line.y1);
      ctx.lineTo(line.x2, line.y2);
      ctx.stroke();
      for (let t = 0.2; t <= 0.8; t += 0.2) {
        const cx = line.x1 + (line.x2 - line.x1) * t;
        const cy = line.y1 + (line.y2 - line.y1) * t + Math.sin(this.worldTime * 4 + cx) * 2;
        ctx.fillStyle = clothColors[Math.floor((cx + cy) * 0.1) % clothColors.length];
        ctx.fillRect(cx - 4, cy, 8, 9);
      }
    }

    // Coastal palm trees along Marina Hills promenade
    for (const palm of PALM_TREES) {
      const sway = Math.sin(this.worldTime * 2.2 + palm.x * 0.02) * 3;
      ctx.save();
      ctx.translate(palm.x + sway, palm.y);
      ctx.fillStyle = '#0e4d45';
      for (let i = 0; i < 6; i++) {
        ctx.rotate(Math.PI / 3);
        ctx.beginPath();
        ctx.ellipse(palm.r * 0.55, 0, palm.r * 0.65, 5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#1b7a68';
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Marina Lighthouse Tower at the end of the Pier
    const lh = LANDMARKS.lighthouse;
    ctx.save();
    ctx.translate(lh.x, lh.y + 38);
    ctx.fillStyle = '#1e2c38';
    ctx.beginPath();
    ctx.arc(0, 0, 32, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e6eef2';
    ctx.beginPath();
    ctx.arc(0, 0, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff2e55';
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff5cc';
    ctx.beginPath();
    ctx.arc(0, 0, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private renderLightingLayer(
    ctx: CanvasRenderingContext2D,
    camLeft: number,
    camTop: number,
    w: number,
    h: number
  ): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Warm sodium-vapor street lamps & Film Street neon street pools
    for (const lamp of STREET_LAMPS) {
      if (lamp.x < camLeft - 140 || lamp.x > camLeft + w + 140 || lamp.y < camTop - 140 || lamp.y > camTop + h + 140) {
        continue;
      }
      const g = ctx.createRadialGradient(lamp.x, lamp.y, 2, lamp.x, lamp.y, 110);
      g.addColorStop(0, `${lamp.color}40`);
      g.addColorStop(0.45, `${lamp.color}16`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(lamp.x, lamp.y, 110, 0, Math.PI * 2);
      ctx.fill();
    }

    // Vehicle headlight cones & police siren bloom
    for (const v of this.vehicles) {
      if (v.x < camLeft - 240 || v.x > camLeft + w + 240 || v.y < camTop - 240 || v.y > camTop + h + 240) {
        continue;
      }
      const spec = VEHICLE_SPECS[v.kind];
      ctx.save();
      ctx.translate(v.x, v.y);
      ctx.rotate(v.angle);
      const cone = ctx.createLinearGradient(spec.length / 2, 0, spec.length / 2 + 165, 0);
      cone.addColorStop(0, 'rgba(255, 240, 185, 0.24)');
      cone.addColorStop(1, 'rgba(255, 240, 185, 0)');
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(spec.length / 2, -spec.width * 0.35);
      ctx.lineTo(spec.length / 2 + 165, -52);
      ctx.lineTo(spec.length / 2 + 165, 52);
      ctx.lineTo(spec.length / 2, spec.width * 0.35);
      ctx.closePath();
      ctx.fill();

      if (v.isPolice && (this.wantedLevel > 0 || v.driverIsPlayer)) {
        const sirenCol = Math.sin(v.sirenPhase) > 0 ? 'rgba(255,40,80,0.28)' : 'rgba(30,175,255,0.28)';
        const sg = ctx.createRadialGradient(0, 0, 4, 0, 0, 95);
        sg.addColorStop(0, sirenCol);
        sg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(0, 0, 95, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Sweeping Marina Lighthouse Beam
    const lh = LANDMARKS.lighthouse;
    const beamAngle = this.worldTime * 0.65;
    ctx.save();
    ctx.translate(lh.x, lh.y + 38);
    ctx.rotate(beamAngle);
    const beamGrad = ctx.createLinearGradient(0, 0, 560, 0);
    beamGrad.addColorStop(0, 'rgba(255, 245, 200, 0.34)');
    beamGrad.addColorStop(1, 'rgba(255, 245, 200, 0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(560, -95);
    ctx.lineTo(560, 95);
    ctx.lineTo(0, 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  private renderWaypointArrow(ctx: CanvasRenderingContext2D): void {
    const wp = this.getCurrentWaypoint();
    if (!wp) return;
    const dx = wp.x - this.player.x;
    const dy = wp.y - this.player.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 110) return;

    const a = Math.atan2(dy, dx);
    const radius = this.player.vehicleId !== null ? 58 : 42;
    const ax = this.player.x + Math.cos(a) * radius;
    const ay = this.player.y + Math.sin(a) * radius;

    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(a);
    ctx.fillStyle = this.activeMission ? '#00e5ff' : '#ffd166';
    ctx.beginPath();
    ctx.moveTo(10, 0);
    ctx.lineTo(-7, -6);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-7, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private renderRain(ctx: CanvasRenderingContext2D): void {
    ctx.strokeStyle = 'rgba(175, 230, 255, 0.25)';
    ctx.lineWidth = 1.2;
    const dx = this.settings.rainIntensity === 'storm' ? -7 : -3.5;
    ctx.beginPath();
    for (const r of this.raindrops) {
      ctx.moveTo(r.x, r.y);
      ctx.lineTo(r.x + dx, r.y + r.len);
    }
    ctx.stroke();
  }

  private renderReticle(ctx: CanvasRenderingContext2D, mx: number, my: number): void {
    ctx.save();
    ctx.translate(mx, my);
    ctx.strokeStyle = '#00e5ff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-13, 0);
    ctx.lineTo(-5, 0);
    ctx.moveTo(5, 0);
    ctx.lineTo(13, 0);
    ctx.moveTo(0, -13);
    ctx.lineTo(0, -5);
    ctx.moveTo(0, 5);
    ctx.lineTo(0, 13);
    ctx.stroke();
    ctx.restore();
  }
}

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
