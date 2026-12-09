import { MAIN_MISSIONS } from '../missions';
import { SeededRng } from '../rng';
import { NpcEntity, PlayerState } from '../simTypes';
import {
  LandmarkMarker,
  MissionData,
  ObjectiveData,
  SaveState,
  VehicleKind,
} from '../types';

export interface MissionActivationHooks {
  onTriggerWanted: (stars: number) => void;
  onSpawnMissionVehicle: (x: number, y: number, kind: VehicleKind) => void;
  onSpawnMissionEnemies: (
    x: number,
    y: number,
    count: number,
    group: NonNullable<ObjectiveData['enemyGroup']>
  ) => void;
  onSpawnMissionAllies: (x: number, y: number, count: number) => void;
  onSpawnStealthGuards?: (x: number, y: number, count: number) => void;
  onSpawnVip?: (x: number, y: number, name: string) => void;
  onSpawnFollowTarget?: (
    startX: number,
    startY: number,
    waypoints: Array<{ x: number; y: number }>,
    name: string
  ) => void;
  onClearMissionNpcs?: () => void;
}

export interface MissionStepHooks extends MissionActivationHooks {
  onObjectiveAudio: () => void;
  onSpawnBurst: (x: number, y: number, color: string, count: number, speed: number) => void;
  onToast: (text: string) => void;
  onTimeExpired: () => void;
  onMissionFailed?: (reason: string) => void;
  onMissionFinished: (mission: MissionData, updatedSave: SaveState, goldEarned?: boolean) => void;
}

export class MissionRunner {
  public activeMission: MissionData | null = null;
  public objectiveIdx = 0;
  public checkpointIdx = 0;
  public lastFailedMission: MissionData | null = null;
  public lastCheckpointIdx = 0;
  public lastFailReason: string | null = null;

  public raceWaypointIdx = 0;
  public surviveTimer = 0;
  public missionTimer: number | null = null;
  public targetKillTotal = 0;
  public targetKilled = 0;

  // Phase 4 state
  public waveCurrent = 0;
  public waveTotal = 0;
  public waveDelayTimer = 0;
  public deliveryVisited = new Set<number>();
  public followLostTimer = 0;
  public stealthSpottedCount = 0;
  public missionElapsedSec = 0;
  public minHpPctDuringMission = 1;
  public maxWantedDuringMission = 0;
  public lastGoldEarned = false;

  constructor(
    private readonly rng: SeededRng,
    private readonly landmarks: Record<string, LandmarkMarker>
  ) {}

  public clear(): void {
    this.activeMission = null;
    this.objectiveIdx = 0;
    this.checkpointIdx = 0;
    this.raceWaypointIdx = 0;
    this.surviveTimer = 0;
    this.missionTimer = null;
    this.targetKillTotal = 0;
    this.targetKilled = 0;
    this.waveCurrent = 0;
    this.waveTotal = 0;
    this.waveDelayTimer = 0;
    this.deliveryVisited.clear();
    this.followLostTimer = 0;
    this.stealthSpottedCount = 0;
    this.missionElapsedSec = 0;
    this.minHpPctDuringMission = 1;
    this.maxWantedDuringMission = 0;
  }

  public hasCheckpointRetry(): boolean {
    return this.lastFailedMission !== null;
  }

  public getCurrentObjective(): ObjectiveData | null {
    if (!this.activeMission) return null;
    return this.activeMission.objectives[this.objectiveIdx] ?? null;
  }

  public getCurrentWaypoint(
    player?: Pick<PlayerState, 'x' | 'y'>,
    npcs?: readonly NpcEntity[]
  ): { x: number; y: number } | null {
    const obj = this.getCurrentObjective();
    if (!obj) return null;

    if (obj.type === 'RACE_CHECKPOINTS' && obj.waypoints) {
      const lm = this.landmarks[obj.waypoints[this.raceWaypointIdx]];
      if (lm) return { x: lm.x, y: lm.y };
    }

    if (obj.type === 'TIMED_MULTI_DELIVERY' && obj.waypoints && obj.waypoints.length > 0) {
      let best: { x: number; y: number } | null = null;
      let bestD = Infinity;
      for (let i = 0; i < obj.waypoints.length; i++) {
        if (this.deliveryVisited.has(i)) continue;
        const lm = this.landmarks[obj.waypoints[i]];
        if (!lm) continue;
        const d = player ? Math.hypot(lm.x - player.x, lm.y - player.y) : i;
        if (d < bestD) {
          bestD = d;
          best = { x: lm.x, y: lm.y };
        }
      }
      if (best) return best;
    }

    if (obj.type === 'FOLLOW' && npcs) {
      const target = npcs.find((n) => n.isFollowTarget);
      if (target) return { x: target.x, y: target.y };
    }

    const lm = this.landmarks[obj.targetMarker];
    return lm ? { x: lm.x, y: lm.y } : null;
  }

  public getObjectiveProgressText(
    npcs: readonly NpcEntity[],
    wantedLevel: number
  ): string | null {
    const obj = this.getCurrentObjective();
    if (!obj) return null;

    if (obj.type === 'KILL_TARGET') {
      const left = npcs.filter((n) => n.isMissionTarget).length;
      const done = Math.max(0, this.targetKillTotal - left);
      return `${done}/${this.targetKillTotal} Targets`;
    }
    if (obj.type === 'DEFEND_WAVES') {
      const left = npcs.filter((n) => n.isMissionTarget).length;
      if (this.waveDelayTimer > 0) {
        return `Wave ${this.waveCurrent}/${this.waveTotal} Clear · Next Wave Incoming`;
      }
      return `Wave ${this.waveCurrent}/${this.waveTotal} · ${left} Hostiles`;
    }
    if (obj.type === 'STEALTH') {
      const maxAlert = npcs.reduce(
        (m, n) => (n.isStealthGuard ? Math.max(m, n.alertLevel ?? 0) : m),
        0
      );
      return maxAlert > 5
        ? `Caution ${Math.round(maxAlert)}% · Stay Unseen`
        : 'Undetected · Avoid Vision Cones';
    }
    if (obj.type === 'ESCORT') {
      const vip = npcs.find((n) => n.isVip);
      const hpPct = vip ? Math.max(0, Math.round((vip.hp / vip.maxHp) * 100)) : 0;
      return `${obj.vipName ?? 'VIP'} ${hpPct}% HP`;
    }
    if (obj.type === 'FOLLOW') {
      const target = npcs.find((n) => n.isFollowTarget);
      if (!target) return 'Tail Target';
      return this.followLostTimer > 0.2
        ? `CLOSING IN — Catch Up (${Math.max(0, Math.ceil(3.8 - this.followLostTimer))}s)`
        : `Tailing ${obj.vipName ?? 'Target'}`;
    }
    if (obj.type === 'TIMED_MULTI_DELIVERY') {
      const total = obj.waypoints?.length ?? 1;
      return `${this.deliveryVisited.size}/${total} Drops Delivered`;
    }
    if (obj.type === 'SURVIVE_TIME') {
      return `${Math.ceil(Math.max(0, this.surviveTimer))}s remaining`;
    }
    if (obj.type === 'RACE_CHECKPOINTS' && obj.waypoints) {
      return `Checkpoint ${this.raceWaypointIdx + 1}/${obj.waypoints.length}`;
    }
    if (obj.type === 'ESCAPE_WANTED') {
      return wantedLevel > 0 ? `Lose ${wantedLevel}★ Heat` : 'Clear!';
    }
    return null;
  }

  public start(
    mission: MissionData,
    player: PlayerState,
    hooks: MissionActivationHooks,
    startObjectiveIndex = 0
  ): void {
    this.activeMission = mission;
    this.objectiveIdx = Math.max(0, Math.min(mission.objectives.length - 1, startObjectiveIndex));
    this.checkpointIdx = this.objectiveIdx;
    this.lastFailedMission = null;
    this.lastFailReason = null;
    this.raceWaypointIdx = 0;
    this.surviveTimer = 0;
    this.missionTimer = null;
    this.targetKillTotal = 0;
    this.targetKilled = 0;
    this.waveCurrent = 0;
    this.waveTotal = 0;
    this.waveDelayTimer = 0;
    this.deliveryVisited.clear();
    this.followLostTimer = 0;
    this.stealthSpottedCount = 0;
    this.missionElapsedSec = 0;
    this.minHpPctDuringMission = player.hp / Math.max(1, player.maxHp);
    this.maxWantedDuringMission = 0;
    this.lastGoldEarned = false;
    this.activateCurrentObjective(player, hooks);
  }

  public failCurrentMission(reason: string, hooks?: Pick<MissionStepHooks, 'onToast' | 'onMissionFailed'>): void {
    if (!this.activeMission) return;
    this.lastFailedMission = this.activeMission;
    this.lastCheckpointIdx = this.checkpointIdx;
    this.lastFailReason = reason;
    this.clear();
    hooks?.onToast(reason);
    hooks?.onMissionFailed?.(reason);
  }

  public retryFromCheckpoint(
    player: PlayerState,
    hooks: MissionActivationHooks
  ): { mission: MissionData; checkpointMarker: string } | null {
    const mission = this.lastFailedMission;
    if (!mission) return null;
    const cpIdx = Math.max(0, Math.min(mission.objectives.length - 1, this.lastCheckpointIdx));
    hooks.onClearMissionNpcs?.();
    this.start(mission, player, hooks, cpIdx);
    const prevObj = cpIdx > 0 ? mission.objectives[cpIdx - 1] : null;
    const checkpointMarker = prevObj?.targetMarker ?? mission.startMarker;
    return { mission, checkpointMarker };
  }

  public notifyTargetKilled(): void {
    this.targetKilled++;
  }

  public notifyStealthSpotted(
    guard: NpcEntity,
    npcs: NpcEntity[],
    hooks: MissionStepHooks
  ): void {
    const obj = this.getCurrentObjective();
    if (!obj || obj.type !== 'STEALTH') return;
    this.stealthSpottedCount++;

    if (obj.failOnSpotted) {
      this.failCurrentMission('Spotted by Security — Cover Blown!', hooks);
      return;
    }

    // Escalate to live combat when stealth is optional/soft
    for (const n of npcs) {
      if (n.isStealthGuard) {
        n.isStealthGuard = false;
        n.alertLevel = 100;
      }
    }
    guard.isStealthGuard = false;
    hooks.onTriggerWanted(Math.max(1, obj.triggerWanted ?? 2));
    hooks.onToast('Spotted! Push through to the objective!');
  }

  public notifyVipKilled(vip: NpcEntity, hooks: MissionStepHooks): void {
    const obj = this.getCurrentObjective();
    if (!obj || obj.type !== 'ESCORT') return;
    this.failCurrentMission(`${vip.name ?? obj.vipName ?? 'VIP'} Eliminated!`, hooks);
  }

  public tryCompleteInteract(
    player: PlayerState,
    save: SaveState,
    hooks: MissionStepHooks
  ): boolean {
    const obj = this.getCurrentObjective();
    if (!obj || (obj.type !== 'INTERACT' && obj.type !== 'STEALTH')) return false;
    const lm = this.landmarks[obj.targetMarker];
    if (!lm || Math.hypot(player.x - lm.x, player.y - lm.y) >= 115) return false;
    hooks.onSpawnBurst(lm.x, lm.y, '#00e5ff', 14, 130);
    this.completeObjective(player, save, hooks);
    return true;
  }

  public notifyEnteredVehicle(
    kind: VehicleKind,
    player: PlayerState,
    save: SaveState,
    hooks: MissionStepHooks
  ): boolean {
    const obj = this.getCurrentObjective();
    if (!obj || obj.type !== 'ENTER_VEHICLE') return false;
    if (!obj.spawnVehicle || kind === obj.spawnVehicle) {
      this.completeObjective(player, save, hooks);
      return true;
    }
    return false;
  }

  public update(
    dt: number,
    player: PlayerState,
    wantedLevel: number,
    npcs: readonly NpcEntity[],
    save: SaveState,
    hooks: MissionStepHooks
  ): void {
    const obj = this.getCurrentObjective();
    if (!obj) return;

    this.missionElapsedSec += dt;
    this.minHpPctDuringMission = Math.min(
      this.minHpPctDuringMission,
      player.hp / Math.max(1, player.maxHp)
    );
    this.maxWantedDuringMission = Math.max(this.maxWantedDuringMission, wantedLevel);

    if (this.missionTimer !== null) {
      this.missionTimer -= dt;
      if (this.missionTimer <= 0) {
        this.missionTimer = null;
        this.failCurrentMission('Time Expired!', hooks);
        hooks.onTimeExpired();
        return;
      }
    }

    const lm = this.landmarks[obj.targetMarker];

    if (obj.type === 'GO_TO' || obj.type === 'DELIVER') {
      if (lm && Math.hypot(player.x - lm.x, player.y - lm.y) < 82) {
        hooks.onSpawnBurst(lm.x, lm.y, '#00e5ff', 14, 120);
        this.completeObjective(player, save, hooks);
      }
    } else if (obj.type === 'STEALTH') {
      if (lm && Math.hypot(player.x - lm.x, player.y - lm.y) < 86) {
        hooks.onSpawnBurst(lm.x, lm.y, '#00e5ff', 18, 135);
        this.completeObjective(player, save, hooks);
      }
    } else if (obj.type === 'RACE_CHECKPOINTS') {
      const list = obj.waypoints ?? [obj.targetMarker];
      const cpLm = this.landmarks[list[this.raceWaypointIdx]];
      if (cpLm && Math.hypot(player.x - cpLm.x, player.y - cpLm.y) < 92) {
        hooks.onObjectiveAudio();
        hooks.onSpawnBurst(cpLm.x, cpLm.y, '#ff2e88', 14, 140);
        this.raceWaypointIdx++;
        if (this.raceWaypointIdx >= list.length) {
          this.completeObjective(player, save, hooks);
        } else {
          hooks.onToast(`Checkpoint ${this.raceWaypointIdx}/${list.length}`);
        }
      }
    } else if (obj.type === 'TIMED_MULTI_DELIVERY') {
      const list = obj.waypoints ?? [obj.targetMarker];
      for (let i = 0; i < list.length; i++) {
        if (this.deliveryVisited.has(i)) continue;
        const dropLm = this.landmarks[list[i]];
        if (dropLm && Math.hypot(player.x - dropLm.x, player.y - dropLm.y) < 96) {
          this.deliveryVisited.add(i);
          hooks.onObjectiveAudio();
          hooks.onSpawnBurst(dropLm.x, dropLm.y, '#00e5ff', 16, 150);
          hooks.onToast(`Drop ${this.deliveryVisited.size}/${list.length} Delivered!`);
          if (obj.triggerWanted && obj.triggerWanted > 0) {
            hooks.onTriggerWanted(Math.min(5, obj.triggerWanted + this.deliveryVisited.size - 1));
          }
          break;
        }
      }
      if (this.deliveryVisited.size >= list.length) {
        this.completeObjective(player, save, hooks);
      }
    } else if (obj.type === 'KILL_TARGET') {
      const remaining = npcs.filter((n) => n.isMissionTarget).length;
      if (remaining === 0) {
        this.completeObjective(player, save, hooks);
      }
    } else if (obj.type === 'DEFEND_WAVES') {
      const remaining = npcs.filter((n) => n.isMissionTarget).length;
      if (this.waveDelayTimer > 0) {
        this.waveDelayTimer -= dt;
        if (this.waveDelayTimer <= 0 && lm) {
          this.waveCurrent++;
          const baseCount = obj.value ?? 3;
          const spawnCount = this.waveCurrent === this.waveTotal ? baseCount + 1 : baseCount;
          hooks.onSpawnMissionEnemies(
            lm.x,
            lm.y,
            spawnCount,
            obj.enemyGroup ?? 'zafar_gang'
          );
          hooks.onToast(`Wave ${this.waveCurrent}/${this.waveTotal} Incoming!`);
        }
      } else if (remaining === 0) {
        if (this.waveCurrent >= this.waveTotal) {
          this.completeObjective(player, save, hooks);
        } else {
          this.waveDelayTimer = 2.0;
          hooks.onObjectiveAudio();
          hooks.onToast(`Wave ${this.waveCurrent}/${this.waveTotal} Cleared!`);
        }
      }
    } else if (obj.type === 'ESCORT') {
      const vip = npcs.find((n) => n.isVip);
      if (!vip) {
        this.failCurrentMission(`${obj.vipName ?? 'VIP'} Eliminated!`, hooks);
        return;
      }
      if (
        lm &&
        Math.hypot(player.x - lm.x, player.y - lm.y) < 95 &&
        Math.hypot(vip.x - lm.x, vip.y - lm.y) < 185
      ) {
        hooks.onSpawnBurst(lm.x, lm.y, '#00e5ff', 18, 140);
        this.completeObjective(player, save, hooks);
      }
    } else if (obj.type === 'FOLLOW') {
      const target = npcs.find((n) => n.isFollowTarget);
      if (!target) {
        this.failCurrentMission(`Lost ${obj.vipName ?? 'the target'}!`, hooks);
        return;
      }
      const maxDist = obj.followMaxDist ?? 560;
      const dist = Math.hypot(target.x - player.x, target.y - player.y);
      if (dist > maxDist) {
        this.followLostTimer += dt;
        if (this.followLostTimer >= 3.8) {
          this.failCurrentMission(`Lost sight of ${obj.vipName ?? 'the target'}!`, hooks);
          return;
        }
      } else {
        this.followLostTimer = Math.max(0, this.followLostTimer - dt * 1.5);
      }
      const wps = target.followWaypoints ?? [];
      const finalWp = wps[wps.length - 1] ?? lm;
      if (
        finalWp &&
        Math.hypot(target.x - finalWp.x, target.y - finalWp.y) < 55 &&
        dist < 260
      ) {
        hooks.onSpawnBurst(target.x, target.y, '#ff2e88', 16, 130);
        this.completeObjective(player, save, hooks);
      }
    } else if (obj.type === 'ESCAPE_WANTED') {
      if (wantedLevel === 0) {
        this.completeObjective(player, save, hooks);
      }
    } else if (obj.type === 'SURVIVE_TIME') {
      this.surviveTimer -= dt;
      if (this.surviveTimer <= 0) {
        this.completeObjective(player, save, hooks);
      } else if (
        this.rng.chance(dt * 0.45) &&
        npcs.filter((n) => n.role === 'enemy').length < 4 &&
        lm
      ) {
        hooks.onSpawnMissionEnemies(lm.x, lm.y, 1, obj.enemyGroup ?? 'zafar_gang');
      }
    }
  }

  public completeObjective(
    player: PlayerState,
    save: SaveState,
    hooks: MissionStepHooks
  ): void {
    if (!this.activeMission) return;
    hooks.onObjectiveAudio();
    this.objectiveIdx++;
    if (this.objectiveIdx >= this.activeMission.objectives.length) {
      const completed = this.activeMission;
      const goldEarned = this.evaluateGoldMedal(completed);
      this.lastGoldEarned = goldEarned;
      const updatedSave = this.computeCompletionSave(completed, save, goldEarned);
      this.lastFailedMission = null;
      this.lastFailReason = null;
      this.clear();
      hooks.onMissionFinished(completed, updatedSave, goldEarned);
    } else {
      const nextObj = this.activeMission.objectives[this.objectiveIdx];
      if (nextObj?.checkpoint || this.objectiveIdx >= 1) {
        this.checkpointIdx = this.objectiveIdx;
        hooks.onToast('Checkpoint Reached');
      } else {
        hooks.onToast('Objective Complete');
      }
      this.activateCurrentObjective(player, hooks);
    }
  }

  public evaluateGoldMedal(mission: MissionData): boolean {
    const criteria = mission.goldCriteria;
    if (!criteria) return false;
    if (criteria.maxTimeSec !== undefined && this.missionElapsedSec > criteria.maxTimeSec) {
      return false;
    }
    if (criteria.minHpPct !== undefined && this.minHpPctDuringMission < criteria.minHpPct) {
      return false;
    }
    if (criteria.noSpotted && this.stealthSpottedCount > 0) {
      return false;
    }
    if (criteria.maxWanted !== undefined && this.maxWantedDuringMission > criteria.maxWanted) {
      return false;
    }
    return true;
  }

  private activateCurrentObjective(
    player: PlayerState,
    hooks: MissionActivationHooks
  ): void {
    const obj = this.getCurrentObjective();
    if (!obj) return;

    this.surviveTimer = obj.type === 'SURVIVE_TIME' ? obj.value ?? 20 : 0;
    this.raceWaypointIdx = 0;
    this.missionTimer = obj.timeLimit ?? null;
    this.targetKillTotal = 0;
    this.targetKilled = 0;
    this.waveCurrent = 0;
    this.waveTotal = 0;
    this.waveDelayTimer = 0;
    this.deliveryVisited.clear();
    this.followLostTimer = 0;

    if (obj.triggerWanted && obj.triggerWanted > 0) {
      hooks.onTriggerWanted(obj.triggerWanted);
    }

    const lm = this.landmarks[obj.targetMarker] ?? this.landmarks.gears_garage;
    if (!lm) return;

    if (obj.spawnVehicle) {
      const offsetX = obj.spawnVehicle === 'speedboat' ? 0 : 56;
      const offsetY = obj.spawnVehicle === 'speedboat' ? 0 : 18;
      hooks.onSpawnMissionVehicle(lm.x + offsetX, lm.y + offsetY, obj.spawnVehicle);
    }
    if (obj.type === 'KILL_TARGET') {
      const count = obj.value ?? 4;
      hooks.onSpawnMissionEnemies(lm.x, lm.y, count, obj.enemyGroup ?? 'loan_sharks');
      this.targetKillTotal = count;
    }
    if (obj.type === 'DEFEND_WAVES') {
      this.waveTotal = Math.max(1, obj.waves ?? 3);
      this.waveCurrent = 1;
      const count = obj.value ?? 3;
      hooks.onSpawnMissionEnemies(lm.x, lm.y, count, obj.enemyGroup ?? 'zafar_gang');
      this.targetKillTotal = count;
    }
    if (obj.type === 'STEALTH') {
      hooks.onSpawnStealthGuards?.(lm.x, lm.y, obj.value ?? 3);
    }
    if (obj.type === 'ESCORT') {
      hooks.onSpawnVip?.(player.x + 34, player.y + 18, obj.vipName ?? 'VIP');
      if (obj.value && obj.value > 0) {
        hooks.onSpawnMissionEnemies(lm.x, lm.y, obj.value, obj.enemyGroup ?? 'rathnavel_guards');
      }
    }
    if (obj.type === 'FOLLOW') {
      const ids = obj.waypoints && obj.waypoints.length > 0 ? obj.waypoints : [obj.targetMarker];
      const wps = ids
        .map((id) => this.landmarks[id])
        .filter((m): m is LandmarkMarker => Boolean(m))
        .map((m) => ({ x: m.x, y: m.y }));
      const startX = player.x + 120;
      const startY = player.y + 20;
      hooks.onSpawnFollowTarget?.(startX, startY, wps, obj.vipName ?? 'Suspect');
    }
    if (obj.type === 'SURVIVE_TIME') {
      hooks.onSpawnMissionEnemies(lm.x, lm.y, 4, obj.enemyGroup ?? 'zafar_gang');
    }
    if (obj.withAllies) {
      hooks.onSpawnMissionAllies(player.x, player.y, 3);
    }
  }

  private computeCompletionSave(
    completed: MissionData,
    save: SaveState,
    goldEarned: boolean
  ): SaveState {
    const completedMissionIds = completed.isSide
      ? save.completedMissionIds
      : Array.from(new Set([...save.completedMissionIds, completed.id]));

    const completedSideIds = completed.isSide
      ? Array.from(new Set([...(save.completedSideIds ?? []), completed.id]))
      : [...(save.completedSideIds ?? [])];

    const goldMedalMissionIds = goldEarned
      ? Array.from(new Set([...(save.goldMedalMissionIds ?? []), completed.id]))
      : [...(save.goldMedalMissionIds ?? [])];

    const currentMissionIndex = completed.isSide
      ? save.currentMissionIndex
      : Math.min(
          MAIN_MISSIONS.length - 1,
          Math.max(save.currentMissionIndex, completed.number)
        );

    const unlockedWeapons = [...save.unlockedWeapons];
    if (completed.unlocksWeapon && !unlockedWeapons.includes(completed.unlocksWeapon)) {
      unlockedWeapons.push(completed.unlocksWeapon);
    }

    const goldBonus = goldEarned ? 500 : 0;

    return {
      ...save,
      cash: save.cash + completed.rewardCash + goldBonus,
      completedMissionIds,
      completedSideIds,
      goldMedalMissionIds,
      currentMissionIndex,
      unlockedWeapons,
      respect: save.respect + (completed.isSide ? 15 : 50) + (goldEarned ? 25 : 0),
    };
  }
}
