import { SeededRng } from '../rng';
import {
  BulletEntity,
  CameraState,
  FireZone,
  NpcEntity,
  PlayerState,
  ThrownProjectile,
  VehicleEntity,
  WorldCollision,
} from '../simTypes';
import type { WeaponId } from '../types';
import { VEHICLE_SPECS, WEAPONS } from '../worldData';
import type { CrimeKind } from './policeRules';

export interface CombatHooks {
  onMeleeAudio: (heavy: boolean) => void;
  onGunshotAudio: (isSmg: boolean) => void;
  onHitAudio: () => void;
  onExplosionAudio: () => void;
  onWastedAudio: () => void;
  onHitstop: (duration: number) => void;
  onSlowMo: (duration: number) => void;
  onSpawnBurst: (
    x: number,
    y: number,
    color: string,
    count: number,
    speed: number,
    kind?: 'dot' | 'smoke' | 'spark'
  ) => void;
  onMuzzleFlash?: (x: number, y: number, color: string, radius?: number) => void;
  onNpcKilled?: (npc: NpcEntity) => void;
  onVipKilled?: (vip: NpcEntity) => void;
  onAddWantedHeat: (amount: number) => void;
  onReportCrime?: (
    crime: CrimeKind,
    x: number,
    y: number,
    witnessed: boolean,
    policeOnScene?: boolean
  ) => void;
  onMissionTargetKilled: () => void;
  onCashEarned: (amount: number) => void;
  onPlayerWasted: () => void;
  onVehicleDestroyed?: (vehicle: VehicleEntity, byPlayer: boolean) => void;
  hasLineOfSight?: (x1: number, y1: number, x2: number, y2: number) => boolean;
}

export interface NpcBulletOptions {
  speed?: number;
  damage?: number;
  color?: string;
  life?: number;
}

export const DEFAULT_RESERVE_MAGS = 5;

export function getWeaponReloadDuration(weaponId: WeaponId): number {
  switch (weaponId) {
    case 'pistol':
      return 1.1;
    case 'smg':
      return 1.45;
    case 'shotgun':
      return 1.75;
    default:
      return 0;
  }
}

export function ensurePlayerWeaponAmmo(player: PlayerState, weaponId: WeaponId): void {
  const spec = WEAPONS[weaponId];
  if (!spec || spec.ammoPerClip <= 0 || spec.isMelee) return;
  if (!player.ammoInClip) player.ammoInClip = {};
  if (!player.reserveAmmo) player.reserveAmmo = {};
  if (player.ammoInClip[weaponId] === undefined) {
    player.ammoInClip[weaponId] = spec.ammoPerClip;
  }
  if (player.reserveAmmo[weaponId] === undefined) {
    player.reserveAmmo[weaponId] = spec.ammoPerClip * DEFAULT_RESERVE_MAGS;
  }
}

export function startPlayerReload(player: PlayerState, weaponId: WeaponId = player.weapon): boolean {
  const spec = WEAPONS[weaponId];
  if (!spec || spec.ammoPerClip <= 0 || spec.isMelee || spec.isThrown) return false;
  ensurePlayerWeaponAmmo(player, weaponId);
  if ((player.reloadTimer ?? 0) > 0) return false;
  const inClip = player.ammoInClip![weaponId] ?? 0;
  const reserve = player.reserveAmmo![weaponId] ?? 0;
  if (inClip >= spec.ammoPerClip || reserve <= 0) return false;
  player.reloadTimer = getWeaponReloadDuration(weaponId);
  player.reloadingWeapon = weaponId;
  return true;
}

export function updatePlayerReload(dt: number, player: PlayerState): boolean {
  if ((player.reloadTimer ?? 0) <= 0) return false;
  player.reloadTimer = Math.max(0, (player.reloadTimer ?? 0) - dt);
  if (player.reloadTimer > 0) return false;
  const wid = player.reloadingWeapon ?? player.weapon;
  player.reloadingWeapon = null;
  const spec = WEAPONS[wid];
  if (!spec || spec.ammoPerClip <= 0) return false;
  ensurePlayerWeaponAmmo(player, wid);
  const inClip = player.ammoInClip![wid] ?? 0;
  const reserve = player.reserveAmmo![wid] ?? 0;
  const needed = Math.max(0, spec.ammoPerClip - inClip);
  const taken = Math.min(needed, reserve);
  player.ammoInClip![wid] = inClip + taken;
  player.reserveAmmo![wid] = reserve - taken;
  return true;
}

export function grantPlayerAmmo(player: PlayerState, weaponId: WeaponId, amount: number): void {
  const spec = WEAPONS[weaponId];
  if (!spec || spec.ammoPerClip <= 0 || amount <= 0) return;
  ensurePlayerWeaponAmmo(player, weaponId);
  player.reserveAmmo![weaponId] = Math.min(
    spec.ammoPerClip * 20,
    (player.reserveAmmo![weaponId] ?? 0) + Math.round(amount)
  );
}

export class CombatSystem {
  private nextThrownId = 1;

  constructor(
    private readonly rng: SeededRng,
    private readonly collision: WorldCollision
  ) {}

  public performPlayerAttack(
    player: PlayerState,
    cam: CameraState,
    wantedLevel: number,
    npcs: NpcEntity[],
    bullets: BulletEntity[],
    hooks: CombatHooks,
    thrownProjectiles?: ThrownProjectile[],
    vehicles?: VehicleEntity[]
  ): void {
    const spec = WEAPONS[player.weapon];

    // Enforce reload lock & magazine ammo when ammo tracking is active
    if (!spec.isMelee && spec.ammoPerClip > 0 && player.ammoInClip) {
      if ((player.reloadTimer ?? 0) > 0) return;
      ensurePlayerWeaponAmmo(player, spec.id);
      const inClip = player.ammoInClip[spec.id] ?? 0;
      if (inClip <= 0) {
        if (!spec.isThrown) startPlayerReload(player, spec.id);
        return;
      }
      player.ammoInClip[spec.id] = inClip - 1;
      if (player.ammoInClip[spec.id] === 0 && !spec.isThrown && (player.reserveAmmo?.[spec.id] ?? 0) > 0) {
        startPlayerReload(player, spec.id);
      }
    }

    player.attackCooldown = spec.cooldown;

    if (spec.isMelee) {
      player.meleeSwingTimer = 0.16;
      hooks.onMeleeAudio(spec.id === 'pipe');
      const reachX = player.x + Math.cos(player.angle) * (spec.range * 0.65);
      const reachY = player.y + Math.sin(player.angle) * (spec.range * 0.65);
      let hitSomeone = false;
      for (let i = npcs.length - 1; i >= 0; i--) {
        const npc = npcs[i];
        if (npc.role === 'ally' || npc.isVip) continue;
        if (Math.hypot(npc.x - reachX, npc.y - reachY) < spec.range * 0.72) {
          this.damageNpc(npc, spec.damage, true, cam, npcs, hooks);
          hitSomeone = true;
        }
      }
      if (hitSomeone) {
        hooks.onHitstop(0.04);
        cam.shake = Math.max(cam.shake, 5);
      }
      return;
    }

    if (spec.isThrown && thrownProjectiles) {
      player.meleeSwingTimer = 0.14;
      hooks.onMeleeAudio(false);
      this.throwProjectile(
        spec.id === 'molotov' ? 'molotov' : 'grenade',
        player.x,
        player.y,
        player.angle,
        true,
        thrownProjectiles,
        355
      );
      return;
    }

    player.shootAnimTimer = 0.14;
    hooks.onGunshotAudio(spec.id === 'smg');
    const pellets = spec.pellets ?? 1;
    const speed = spec.id === 'shotgun' ? 680 : 760;

    for (let p = 0; p < pellets; p++) {
      const spread =
        pellets > 1
          ? ((p / (pellets - 1)) - 0.5) * spec.spread + this.rng.range(-0.04, 0.04)
          : this.rng.range(-0.5, 0.5) * spec.spread;
      const angle = player.angle + spread;
      const muzzleX = player.x + Math.cos(angle) * 18;
      const muzzleY = player.y + Math.sin(angle) * 18;
      bullets.push({
        x: muzzleX,
        y: muzzleY,
        prevX: muzzleX,
        prevY: muzzleY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        damage: spec.damage,
        fromPlayerOrAlly: true,
        life: spec.range / speed,
        color: spec.color,
      });
    }

    const flashX = player.x + Math.cos(player.angle) * 18;
    const flashY = player.y + Math.sin(player.angle) * 18;
    hooks.onMuzzleFlash?.(
      flashX,
      flashY,
      spec.id === 'shotgun' ? '#ff9e3d' : '#ffd166',
      spec.id === 'shotgun' ? 124 : spec.id === 'smg' ? 78 : 96
    );
    hooks.onSpawnBurst(flashX, flashY, '#ffd166', pellets > 1 ? 8 : 4, 130, 'spark');
    cam.shake = Math.max(cam.shake, spec.id === 'shotgun' ? 6.4 : spec.id === 'smg' ? 2.8 : 4.2);

    const canSeePlayer = (ox: number, oy: number, range: number): boolean => {
      if (Math.hypot(ox - player.x, oy - player.y) >= range) return false;
      return hooks.hasLineOfSight ? hooks.hasLineOfSight(ox, oy, player.x, player.y) : true;
    };

    const closeCopNpc = npcs.some(
      (n) => n.role === 'police' && canSeePlayer(n.x, n.y, 340)
    );
    const closeCopCruiser =
      vehicles?.some(
        (v) => v.isPolice && !v.driverIsPlayer && !v.isWrecked && canSeePlayer(v.x, v.y, 440)
      ) ?? false;
    const closeCop = closeCopNpc || closeCopCruiser;
    if (closeCop) {
      if (wantedLevel === 1) {
        const arrestingCopClose =
          npcs.some((n) => n.role === 'police' && canSeePlayer(n.x, n.y, 250)) ||
          (vehicles?.some(
            (v) => v.isPolice && !v.driverIsPlayer && !v.isWrecked && canSeePlayer(v.x, v.y, 300)
          ) ??
            false);
        if (arrestingCopClose) {
          if (hooks.onReportCrime) {
            hooks.onReportCrime('resist_arrest', player.x, player.y, true, true);
          } else {
            hooks.onAddWantedHeat(20);
          }
        }
      } else if (wantedLevel === 0) {
        if (hooks.onReportCrime) {
          hooks.onReportCrime('gunfire_public', player.x, player.y, true, true);
        } else {
          hooks.onAddWantedHeat(20);
        }
      }
    }
  }

  public throwProjectile(
    kind: 'molotov' | 'grenade',
    x: number,
    y: number,
    angle: number,
    fromPlayer: boolean,
    thrownProjectiles: ThrownProjectile[],
    speed = 340
  ): ThrownProjectile {
    const proj: ThrownProjectile = {
      id: this.nextThrownId++,
      kind,
      x: x + Math.cos(angle) * 16,
      y: y + Math.sin(angle) * 16,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      z: 14,
      vz: 115,
      fuse: kind === 'molotov' ? 0.85 : 1.35,
      fromPlayer,
    };
    thrownProjectiles.push(proj);
    return proj;
  }

  public updateThrownAndFire(
    dt: number,
    player: PlayerState,
    cam: CameraState,
    npcs: NpcEntity[],
    thrownProjectiles: ThrownProjectile[],
    fireZones: FireZone[],
    hooks: CombatHooks,
    vehicles?: VehicleEntity[]
  ): void {
    // 1. Update airborne / bouncing thrown projectiles
    for (let i = thrownProjectiles.length - 1; i >= 0; i--) {
      const pr = thrownProjectiles[i];
      const nx = pr.x + pr.vx * dt;
      const ny = pr.y + pr.vy * dt;

      let hitWall = false;
      if (this.collision.collidesBuilding(nx, pr.y, 6)) {
        pr.vx *= -0.45;
        hitWall = true;
      } else {
        pr.x = nx;
      }
      if (this.collision.collidesBuilding(pr.x, ny, 6)) {
        pr.vy *= -0.45;
        hitWall = true;
      } else {
        pr.y = ny;
      }

      pr.vz -= 340 * dt;
      pr.z += pr.vz * dt;
      if (pr.z <= 0) {
        pr.z = 0;
        if (pr.kind === 'molotov') {
          pr.fuse = 0; // Shatter on impact
        } else {
          pr.vz = Math.abs(pr.vz) * 0.42;
          pr.vx *= 0.65;
          pr.vy *= 0.65;
        }
      }
      if (pr.kind === 'molotov' && hitWall) {
        pr.fuse = 0;
      }

      pr.fuse -= dt;
      if (pr.fuse <= 0) {
        thrownProjectiles.splice(i, 1);
        if (pr.kind === 'molotov') {
          hooks.onExplosionAudio();
          hooks.onMuzzleFlash?.(pr.x, pr.y, '#ff6b35', 140);
          hooks.onSpawnBurst(pr.x, pr.y, '#ff9e3d', 16, 160, 'spark');
          hooks.onSpawnBurst(pr.x, pr.y, '#ff2e88', 8, 90, 'smoke');
          cam.shake = Math.max(cam.shake, 5.5);
          fireZones.push({
            x: pr.x,
            y: pr.y,
            radius: 68,
            life: 5.2,
            maxLife: 5.2,
            damageTick: 0.05,
            fromPlayer: pr.fromPlayer,
          });
        } else {
          // Frag grenade detonation
          const blastRadius = 122;
          hooks.onExplosionAudio();
          hooks.onHitstop(0.055);
          hooks.onMuzzleFlash?.(pr.x, pr.y, '#ffd166', 180);
          hooks.onSpawnBurst(pr.x, pr.y, '#ffd166', 24, 230, 'spark');
          hooks.onSpawnBurst(pr.x, pr.y, '#ff6b35', 14, 150, 'smoke');
          cam.shake = Math.max(cam.shake, 11);

          if (pr.fromPlayer && hooks.onReportCrime) {
            const policeNear = npcs.some(
              (n) => n.role === 'police' && Math.hypot(n.x - pr.x, n.y - pr.y) < 520
            );
            const civNear =
              policeNear ||
              npcs.some(
                (n) => n.role === 'civilian' && Math.hypot(n.x - pr.x, n.y - pr.y) < 520
              );
            hooks.onReportCrime('vehicle_explosion', pr.x, pr.y, civNear, policeNear);
          }

          for (let j = npcs.length - 1; j >= 0; j--) {
            const npc = npcs[j];
            if (pr.fromPlayer && (npc.role === 'ally' || npc.isVip)) continue;
            const d = Math.hypot(npc.x - pr.x, npc.y - pr.y);
            if (d <= blastRadius) {
              const falloff = 1 - (d / blastRadius) * 0.55;
              this.damageNpc(npc, Math.round(WEAPONS.grenade.damage * falloff), pr.fromPlayer, cam, npcs, hooks);
            }
          }
          if (vehicles) {
            for (const veh of vehicles) {
              if (veh.isWrecked) continue;
              const d = Math.hypot(veh.x - pr.x, veh.y - pr.y);
              if (d <= blastRadius + 24) {
                const falloff = 1 - (d / (blastRadius + 24)) * 0.5;
                this.damageVehicle(
                  veh,
                  Math.round(WEAPONS.grenade.damage * 1.15 * falloff),
                  pr.fromPlayer,
                  player,
                  cam,
                  npcs,
                  vehicles,
                  hooks
                );
              }
            }
          }
          const playerDist = Math.hypot(player.x - pr.x, player.y - pr.y);
          if (playerDist <= blastRadius) {
            const selfScale = pr.fromPlayer ? 0.45 : 0.75;
            const falloff = 1 - (playerDist / blastRadius) * 0.5;
            this.damagePlayer(player, cam, Math.round(52 * falloff * selfScale), hooks);
          }
        }
      }
    }

    // 2. Update active Molotov fire pools
    for (let i = fireZones.length - 1; i >= 0; i--) {
      const fz = fireZones[i];
      fz.life -= dt;
      fz.damageTick -= dt;
      if (fz.life <= 0) {
        fireZones.splice(i, 1);
        continue;
      }

      if (this.rng.chance(dt * 12)) {
        const a = this.rng.range(0, Math.PI * 2);
        const r = this.rng.range(0, fz.radius * 0.85);
        hooks.onSpawnBurst(fz.x + Math.cos(a) * r, fz.y + Math.sin(a) * r, '#ff9e3d', 1, 45, 'spark');
      }

      if (fz.damageTick <= 0) {
        fz.damageTick = 0.35;
        for (let j = npcs.length - 1; j >= 0; j--) {
          const npc = npcs[j];
          if (fz.fromPlayer && (npc.role === 'ally' || npc.isVip)) continue;
          if (Math.hypot(npc.x - fz.x, npc.y - fz.y) <= fz.radius) {
            this.damageNpc(npc, 14, fz.fromPlayer, cam, npcs, hooks);
          }
        }
        if (vehicles) {
          for (const veh of vehicles) {
            if (veh.isWrecked) continue;
            if (Math.hypot(veh.x - fz.x, veh.y - fz.y) <= fz.radius + 18) {
              this.damageVehicle(veh, 18, fz.fromPlayer, player, cam, npcs, vehicles, hooks);
            }
          }
        }
        if (Math.hypot(player.x - fz.x, player.y - fz.y) <= fz.radius) {
          this.damagePlayer(player, cam, fz.fromPlayer ? 6 : 11, hooks);
        }
      }
    }
    // Step burning vehicles (<=25% HP slowly ignite toward detonation)
    if (vehicles) {
      for (const veh of vehicles) {
        if (veh.isWrecked) continue;
        if (veh.hp > 0 && veh.hp <= veh.maxHp * 0.25) {
          veh.burningTimer = (veh.burningTimer ?? 4.2) - dt;
          if (this.rng.chance(dt * 14)) {
            hooks.onSpawnBurst(veh.x, veh.y, '#ff6b35', 1, 55, 'smoke');
          }
          if (veh.burningTimer <= 0) {
            this.damageVehicle(veh, veh.hp + 10, true, player, cam, npcs, vehicles, hooks);
          }
        }
      }
    }
  }

  public fireNpcBullet(
    npc: NpcEntity,
    friendly: boolean,
    bullets: BulletEntity[],
    hooks: Pick<CombatHooks, 'onGunshotAudio' | 'onMuzzleFlash'>,
    angleOffset = 0,
    opts?: NpcBulletOptions
  ): void {
    npc.shootAnimTimer = 0.16;
    const jitter = opts?.speed && opts.speed > 800 ? 0.015 : 0.06;
    const a = npc.angle + angleOffset + this.rng.range(-jitter, jitter);
    const speed = opts?.speed ?? 520;
    const sx = npc.x + Math.cos(a) * 14;
    const sy = npc.y + Math.sin(a) * 14;
    bullets.push({
      x: sx,
      y: sy,
      prevX: sx,
      prevY: sy,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      damage: opts?.damage ?? (npc.role === 'boss' ? 12 : 8),
      fromPlayerOrAlly: friendly,
      life: opts?.life ?? 0.72,
      color: opts?.color ?? (friendly ? '#10b981' : npc.role === 'boss' ? '#ffd166' : '#ff3b5c'),
    });
    hooks.onMuzzleFlash?.(sx, sy, opts?.color ?? '#ff9e3d', 74);
    hooks.onGunshotAudio(npc.weapon === 'smg');
  }

  public updateBullets(
    dt: number,
    player: PlayerState,
    cam: CameraState,
    npcs: NpcEntity[],
    bullets: BulletEntity[],
    hooks: CombatHooks,
    vehicles?: VehicleEntity[]
  ): void {
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0) {
        bullets.splice(i, 1);
        continue;
      }

      if (this.collision.collidesBuilding(b.x, b.y, 3)) {
        hooks.onSpawnBurst(b.x, b.y, '#ff9e3d', 5, 95, 'spark');
        bullets.splice(i, 1);
        continue;
      }

      let hit = false;
      if (b.fromPlayerOrAlly) {
        for (let j = npcs.length - 1; j >= 0; j--) {
          const npc = npcs[j];
          if (npc.role === 'ally' || npc.isVip) continue;
          if (Math.hypot(npc.x - b.x, npc.y - b.y) < 16) {
            this.damageNpc(npc, b.damage, true, cam, npcs, hooks);
            hit = true;
            break;
          }
        }
        if (!hit && vehicles) {
          for (let j = 0; j < vehicles.length; j++) {
            const veh = vehicles[j];
            if (veh.isWrecked || veh.driverIsPlayer) continue;
            const sp = VEHICLE_SPECS[veh.kind];
            const hitR = Math.max(sp.width, sp.length) * 0.45;
            if (Math.hypot(veh.x - b.x, veh.y - b.y) < hitR) {
              this.damageVehicle(veh, b.damage, true, player, cam, npcs, vehicles, hooks);
              hit = true;
              break;
            }
          }
        }
      } else {
        const playerRadius = player.vehicleId !== null ? 24 : 15;
        if (Math.hypot(player.x - b.x, player.y - b.y) < playerRadius) {
          const dmg = player.vehicleId !== null ? b.damage * 0.55 : b.damage;
          this.damagePlayer(player, cam, dmg, hooks);
          hit = true;
        } else {
          // Hostile bullets can also injure an escorted VIP
          for (let j = npcs.length - 1; j >= 0; j--) {
            const npc = npcs[j];
            if (!npc.isVip) continue;
            if (Math.hypot(npc.x - b.x, npc.y - b.y) < 16) {
              this.damageNpc(npc, b.damage * 0.8, false, cam, npcs, hooks);
              hit = true;
              break;
            }
          }
        }
      }

      if (hit) bullets.splice(i, 1);
    }
  }

  public damageVehicle(
    v: VehicleEntity,
    dmg: number,
    byPlayer: boolean,
    player: PlayerState,
    cam: CameraState,
    npcs: NpcEntity[],
    vehicles: VehicleEntity[],
    hooks: CombatHooks
  ): void {
    if (v.isWrecked || dmg <= 0) return;
    v.hp = Math.max(0, v.hp - dmg);
    v.hitFlash = 0.14;
    hooks.onSpawnBurst(v.x, v.y, '#ffd166', 4, 120, 'spark');

    // Low HP tyre puncture & smoke warning
    if (!v.tiresPopped && v.hp > 0 && v.hp <= v.maxHp * 0.45 && this.rng.chance(0.28)) {
      v.tiresPopped = true;
      hooks.onSpawnBurst(v.x, v.y, '#cbd5e1', 6, 80, 'smoke');
    }

    if (v.hp <= 0) {
      v.isWrecked = true;
      v.driverIsPlayer = false;
      v.vx = 0;
      v.vy = 0;
      v.tiresPopped = true;
      hooks.onExplosionAudio();
      hooks.onHitstop(0.06);
      hooks.onMuzzleFlash?.(v.x, v.y, '#ff9e3d', 200);
      hooks.onSpawnBurst(v.x, v.y, '#ffd166', 26, 250, 'spark');
      hooks.onSpawnBurst(v.x, v.y, '#475569', 16, 130, 'smoke');
      cam.shake = Math.max(cam.shake, 12);
      hooks.onVehicleDestroyed?.(v, byPlayer);

      if (byPlayer && hooks.onReportCrime) {
        const policeNear =
          v.isPolice ||
          npcs.some((n) => n.role === 'police' && Math.hypot(n.x - v.x, n.y - v.y) < 520) ||
          vehicles.some((o) => o.id !== v.id && o.isPolice && !o.isWrecked && Math.hypot(o.x - v.x, o.y - v.y) < 520);
        hooks.onReportCrime(
          v.isPolice ? 'destroy_police_vehicle' : 'vehicle_explosion',
          v.x,
          v.y,
          true,
          policeNear
        );
      }

      // Blast shockwave damages nearby NPCs, player, and adjacent vehicles
      const blastR = 115;
      for (let j = npcs.length - 1; j >= 0; j--) {
        const npc = npcs[j];
        const d = Math.hypot(npc.x - v.x, npc.y - v.y);
        if (d <= blastR) {
          this.damageNpc(npc, Math.round(95 * (1 - d / (blastR * 1.25))), byPlayer, cam, npcs, hooks);
        }
      }
      const pd = Math.hypot(player.x - v.x, player.y - v.y);
      if (pd <= blastR) {
        this.damagePlayer(player, cam, Math.round(45 * (1 - pd / (blastR * 1.2))), hooks);
      }
    }
  }

  public damageNpc(
    npc: NpcEntity,
    dmg: number,
    byPlayer: boolean,
    cam: CameraState,
    npcs: NpcEntity[],
    hooks: CombatHooks
  ): void {
    npc.hp -= dmg;
    npc.hitFlash = 0.14;
    hooks.onHitAudio();
    hooks.onSpawnBurst(npc.x, npc.y, '#ff2e88', 6, 120, 'spark');

    if (npc.hp <= 0) {
      hooks.onSpawnBurst(
        npc.x,
        npc.y,
        npc.role === 'boss' ? '#ffd166' : '#ff9e3d',
        npc.role === 'boss' ? 28 : 12,
        175,
        'spark'
      );
      hooks.onNpcKilled?.(npc);
      if (npc.isVip) {
        hooks.onVipKilled?.(npc);
      }
      if (npc.role === 'boss') {
        hooks.onExplosionAudio();
        hooks.onSlowMo(0.9);
        cam.shake = 14;
      }
      if (npc.isMissionTarget) {
        hooks.onMissionTargetKilled();
      }
      if (byPlayer && (npc.role === 'civilian' || npc.role === 'police')) {
        if (hooks.onReportCrime) {
          const policeOnScene =
            npc.role === 'police' ||
            npcs.some(
              (other) =>
                other.id !== npc.id &&
                other.role === 'police' &&
                Math.hypot(other.x - npc.x, other.y - npc.y) < 380
            );
          const witnessed =
            policeOnScene ||
            npcs.some(
              (other) =>
                other.id !== npc.id &&
                other.role === 'civilian' &&
                Math.hypot(other.x - npc.x, other.y - npc.y) < 380
            );
          hooks.onReportCrime(
            npc.role === 'police' ? 'kill_police' : 'kill_civilian',
            npc.x,
            npc.y,
            witnessed,
            policeOnScene
          );
        } else {
          hooks.onAddWantedHeat(24);
        }
      }
      if (byPlayer && (npc.role === 'enemy' || npc.role === 'boss')) {
        hooks.onCashEarned(npc.role === 'boss' ? 500 : 35);
      }
      const idx = npcs.findIndex((n) => n.id === npc.id);
      if (idx !== -1) npcs.splice(idx, 1);
    } else if (byPlayer && (npc.role === 'civilian' || npc.role === 'police') && hooks.onReportCrime) {
      const policeOnScene =
        npc.role === 'police' ||
        npcs.some(
          (other) =>
            other.id !== npc.id &&
            other.role === 'police' &&
            Math.hypot(other.x - npc.x, other.y - npc.y) < 340
        );
      const witnessed =
        policeOnScene ||
        npcs.some(
          (other) =>
            other.id !== npc.id &&
            other.role === 'civilian' &&
            Math.hypot(other.x - npc.x, other.y - npc.y) < 340
        );
      hooks.onReportCrime(
        npc.role === 'police' ? 'assault_police' : 'assault_civilian',
        npc.x,
        npc.y,
        witnessed,
        policeOnScene
      );
    }
  }

  public damagePlayer(
    player: PlayerState,
    cam: CameraState,
    dmg: number,
    hooks: Pick<CombatHooks, 'onHitAudio' | 'onWastedAudio' | 'onPlayerWasted'>
  ): void {
    // Dodge-roll invulnerability frames
    if ((player.dodgeTimer ?? 0) > 0) {
      return;
    }

    player.hitFlash = 0.16;
    cam.shake = Math.max(cam.shake, 4.5);
    hooks.onHitAudio();
    let remaining = dmg;
    if (player.armour > 0) {
      const absorbed = Math.min(player.armour, remaining * 0.7);
      player.armour -= absorbed;
      remaining -= absorbed;
    }
    player.hp = Math.max(0, player.hp - remaining);

    if (player.hp <= 0) {
      hooks.onWastedAudio();
      hooks.onPlayerWasted();
    }
  }
}
