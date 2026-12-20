import type { CharacterSpriteVariant } from '../assets/palette';
import type { KaiOutfitId, VehicleKind, WeaponId } from '../types';
import {
  resolveCharacterAssetId,
  resolveVehicleAssetId,
} from './assetCatalog';
import type { MadrasVehicleArchetype } from './threeModels';

/**
 * Custom GLB Asset Mapping for 3D models compiled from `3d models/` into
 * `public/models/custom_manifest.json`.
 *
 * Pure & deterministic (zero Three.js / DOM dependencies) so it can be unit-tested
 * and queried by both simulation/world code and ThreeRenderer.
 */

const CUSTOM_TWO_WHEELER_SET = new Set<string>([
  'veh_police_harley',
  'veh_classic_motorbike',
  'veh_street_motorbike',
  'veh_nmax_scooter',
  'veh_raider_moto',
]);

export const ALL_CUSTOM_VEHICLE_ASSET_IDS = [
  'veh_porsche_992',
  'veh_alfa_stradale',
  'veh_police_cruiser',
  'veh_police_harley',
  'veh_rusty_sedan',
  'veh_tuktuk',
  'veh_city_car_1',
  'veh_city_car_2',
  'veh_city_car_3',
  'veh_city_car_4',
  'veh_classic_motorbike',
  'veh_street_motorbike',
  'veh_nmax_scooter',
  'veh_raider_moto',
] as const;

export const ALL_CUSTOM_WEAPON_ASSET_IDS = [
  'wpn_tommy_gun',
  'wpn_mp40',
  'wpn_vickers_mg',
  'wpn_persian_sword',
  'wpn_rlyeh_dagger',
  'wpn_pack_pistol',
  'wpn_pack_1',
  'wpn_pack_2',
  'wpn_pack_3',
  'wpn_pack_4',
  'wpn_pack_5',
  'wpn_pack_6',
  'wpn_pack_7',
  'wpn_pack_8',
  'wpn_pack_9',
  'wpn_pack_10',
  'wpn_pack_11',
] as const;

function absMod(n: number, len: number): number {
  const h = ((n * 2654435761) >>> 0) % len;
  return h;
}

/**
 * Returns the ordered candidate GLB asset IDs for a spawned vehicle `(kind, seed, canonicalArchetype)`.
 * The first candidate is the custom `3d models/` asset assigned to this vehicle instance;
 * the final candidate is always the canonical procedural/manifest archetype ID.
 */
export function resolveCustomVehicleCandidates(
  kind: VehicleKind,
  seed: number,
  canonicalArchetype: MadrasVehicleArchetype
): string[] {
  const canonicalId = resolveVehicleAssetId(canonicalArchetype);
  switch (kind) {
    case 'sports_coupe': {
      const pool = ['veh_porsche_992', 'veh_alfa_stradale'];
      return [pool[absMod(seed, pool.length)], canonicalId];
    }
    case 'police_cruiser': {
      // Mix of Police Cruiser interceptors and Harley-Davidson Police Pursuit Bikes
      const pool = ['veh_police_cruiser', 'veh_police_cruiser', 'veh_police_harley'];
      return [pool[absMod(seed, pool.length)], canonicalId];
    }
    case 'auto_rickshaw':
      return ['veh_tuktuk', canonicalId];
    case 'taxi': {
      const pool = ['veh_city_car_4', 'veh_city_car_3', 'veh_city_car_1'];
      return [pool[absMod(seed, pool.length)], canonicalId];
    }
    case 'rusty_sedan': {
      const pool = ['veh_rusty_sedan', 'veh_city_car_1', 'veh_city_car_2', 'veh_city_car_3'];
      return [pool[absMod(seed, pool.length)], canonicalId];
    }
    case 'scooter': {
      const pool = [
        'veh_nmax_scooter',
        'veh_classic_motorbike',
        'veh_street_motorbike',
        'veh_raider_moto',
      ];
      return [pool[absMod(seed, pool.length)], canonicalId];
    }
    case 'armoured_van':
    case 'gold_truck':
    case 'speedboat':
    default:
      return [canonicalId];
  }
}

export function isCustomTwoWheelerAsset(assetId: string | null | undefined): boolean {
  return typeof assetId === 'string' && CUSTOM_TWO_WHEELER_SET.has(assetId);
}

/**
 * Resolves the preferred contemporary custom GLB asset ID for a weapon equipped by Kai or an NPC.
 * Uses cohesive modern firearm/tactical models from the weapon pack (`wpn_pack_*`) and excludes
 * legacy fantasy/WWII models (`wpn_persian_sword`, `wpn_rlyeh_dagger`, `wpn_mp40`, `wpn_vickers_mg`,
 * `wpn_tommy_gun`) to preserve Contemporary Realistic Greater Chennai visual consistency.
 */
export function resolveCustomWeaponAssetId(
  weapon: WeaponId,
  variant: CharacterSpriteVariant | KaiOutfitId,
  seed = 0
): string | null {
  switch (weapon) {
    case 'pistol':
      return variant === 'police' ? 'wpn_pack_1' : 'wpn_pack_pistol';
    case 'smg': {
      const pool = variant === 'police' || variant === 'ally'
        ? ['wpn_pack_4', 'wpn_pack_7', 'wpn_pack_8']
        : ['wpn_pack_2', 'wpn_pack_9', 'wpn_pack_10'];
      return pool[absMod(seed, pool.length)];
    }
    case 'shotgun': {
      const pool = ['wpn_pack_3', 'wpn_pack_5', 'wpn_pack_6', 'wpn_pack_11'];
      return pool[absMod(seed, pool.length)];
    }
    case 'pipe':
      return null; // Uses grounded contemporary steel pipe / baton procedural rig
    case 'fists':
    case 'molotov':
    case 'grenade':
    default:
      return null;
  }
}

export function resolveNpcGlbCandidates(variant: CharacterSpriteVariant): string[] {
  switch (variant) {
    case 'police':
      return ['char_police_fuse', 'char_tn_police'];
    case 'boss_rathnavel':
      return ['char_boss_maharaja', 'char_madras_citizen'];
    case 'enemy_guard':
    case 'enemy_shark':
    case 'enemy_zafar':
      return ['char_enemy_gang', 'char_madras_citizen'];
    case 'ally':
      return ['char_ally', 'char_madras_citizen'];
    case 'civilian_b':
      return ['char_citizen_b', 'char_madras_citizen'];
    default:
      return [resolveCharacterAssetId(variant)];
  }
}
