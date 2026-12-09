import { SeededRng } from '../rng';
import { NpcEntity, PlayerState, SpikeStripEntity, VehicleEntity } from '../simTypes';

export interface WantedUpdateHooks {
  lockedHeat: boolean;
  onSirenChirp: () => void;
  onHeatCleared: () => void;
  onPlayerBusted: () => void;
  onSpawnPoliceCruiser: (x: number, y: number, angle: number) => void;
  onSpawnPoliceOfficer: (x: number, y: number) => void;
  onDeployRoadblock?: (playerX: number, playerY: number, playerVx: number, playerVy: number) => void;
}

export class WantedSystem {
  public level = 0; // 0..5
  public heat = 0; // 0..100
  public cooldown = 0;
  private policeSpawnTimer = 0;
  private roadblockTimer = 0;
  private sirenTimer = 0;

  constructor(private readonly rng: SeededRng) {}

  public reset(): void {
    this.level = 0;
    this.heat = 0;
    this.cooldown = 0;
    this.policeSpawnTimer = 0;
    this.roadblockTimer = 0;
    this.sirenTimer = 0;
  }

  public getCooldownPct(): number {
    return this.level > 0 ? Math.min(1, Math.max(0, this.cooldown / 18)) : 0;
  }

  public setLevel(stars: number, onEscalate?: () => void): void {
    const clamped = Math.max(0, Math.min(5, Math.round(stars)));
    if (clamped > this.level) {
      onEscalate?.();
      this.cooldown = 14 + clamped * 3;
      if (clamped >= 3 && this.roadblockTimer > 2) {
        this.roadblockTimer = 2;
      }
    }
    this.level = clamped;
    this.heat = clamped * 20;
    if (clamped === 0) {
      this.cooldown = 0;
      this.roadblockTimer = 0;
    }
  }

  public addHeat(amount: number, onEscalate?: () => void): void {
    if (amount <= 0) return;
    this.heat = Math.min(100, this.heat + amount);
    const newLevel = Math.min(5, Math.ceil(this.heat / 20));
    if (newLevel > this.level) {
      this.level = newLevel;
      onEscalate?.();
      if (newLevel >= 3 && this.roadblockTimer > 2.5) {
        this.roadblockTimer = 2.5;
      }
    }
    this.cooldown = Math.max(this.cooldown, 12 + this.level * 3);
  }

  public update(
    dt: number,
    player: PlayerState,
    vehicles: readonly VehicleEntity[],
    npcs: NpcEntity[],
    hooks: WantedUpdateHooks,
    spikeStrips?: SpikeStripEntity[]
  ): void {
    if (this.level <= 0) {
      for (let i = npcs.length - 1; i >= 0; i--) {
        if (npcs[i].role === 'police' && !npcs[i].isMissionTarget) {
          npcs.splice(i, 1);
        }
      }
      if (spikeStrips && spikeStrips.length > 0) {
        spikeStrips.length = 0;
      }
      return;
    }

    // Clean up distant or already-triggered spike strips
    if (spikeStrips) {
      for (let i = spikeStrips.length - 1; i >= 0; i--) {
        const s = spikeStrips[i];
        if (Math.hypot(s.x - player.x, s.y - player.y) > 1350) {
          spikeStrips.splice(i, 1);
        }
      }
    }

    this.sirenTimer -= dt;
    if (this.sirenTimer <= 0) {
      this.sirenTimer = 2.6;
      hooks.onSirenChirp();
    }

    const copClose =
      vehicles.some(
        (v) => v.isPolice && !v.driverIsPlayer && Math.hypot(v.x - player.x, v.y - player.y) < 340
      ) ||
      npcs.some(
        (n) => n.role === 'police' && Math.hypot(n.x - player.x, n.y - player.y) < 320
      );

    // Check BUSTED condition (low HP, slow/stopped right next to a police officer)
    const playerSpeed = Math.hypot(player.vx, player.vy);
    const closestCopOfficer = npcs.find(
      (n) => n.role === 'police' && Math.hypot(n.x - player.x, n.y - player.y) < 34
    );
    if (closestCopOfficer && playerSpeed < 22 && player.hp < 25) {
      hooks.onPlayerBusted();
      return;
    }

    if (!copClose && !hooks.lockedHeat) {
      this.cooldown -= dt;
      if (this.cooldown <= 0) {
        this.level = Math.max(0, this.level - 1);
        this.heat = this.level * 20;
        this.cooldown = this.level > 0 ? 9 : 0;
        if (this.level === 0) {
          hooks.onHeatCleared();
        }
      }
    } else {
      this.cooldown = Math.min(18, this.cooldown + dt * 0.45);
    }

    this.policeSpawnTimer -= dt;
    if (this.policeSpawnTimer <= 0) {
      this.policeSpawnTimer = Math.max(3.2, 7.5 - this.level * 0.9);

      const activePoliceCars = vehicles.filter(
        (v) =>
          v.isPolice &&
          !v.driverIsPlayer &&
          !v.isRoadblock &&
          Math.hypot(v.x - player.x, v.y - player.y) < 950
      ).length;
      if (activePoliceCars < Math.min(4, this.level)) {
        const angle = this.rng.range(0, Math.PI * 2);
        hooks.onSpawnPoliceCruiser(
          player.x + Math.cos(angle) * 580,
          player.y + Math.sin(angle) * 480,
          angle + Math.PI
        );
      }

      const activeCops = npcs.filter((n) => n.role === 'police').length;
      if (activeCops < Math.min(6, this.level + 1)) {
        const angle = this.rng.range(0, Math.PI * 2);
        hooks.onSpawnPoliceOfficer(
          player.x + Math.cos(angle) * 430,
          player.y + Math.sin(angle) * 380
        );
      }
    }

    // Deploy tactical police roadblocks & spike strips ahead of the player at Wanted Level 3+
    if (this.level >= 3 && hooks.onDeployRoadblock) {
      this.roadblockTimer -= dt;
      const activeStrips = spikeStrips ? spikeStrips.filter((s) => !s.triggered).length : 0;
      if (this.roadblockTimer <= 0 && activeStrips < 2) {
        this.roadblockTimer = Math.max(8, 16 - this.level * 1.6);
        hooks.onDeployRoadblock(player.x, player.y, player.vx, player.vy);
      }
    }
  }
}
