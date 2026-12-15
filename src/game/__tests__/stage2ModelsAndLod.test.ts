import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import {
  MADRAS_ASSET_BY_ID,
  MADRAS_ASSET_CATALOG,
  normalizeAssetId,
  resolveCharacterAssetId,
  resolveVehicleAssetId,
  validateGlbNodeContract,
  validateManifestAgainstCatalog,
} from '../render/assetCatalog';
import {
  applyProceduralLodToRig,
  createEntityLodCounters,
  evaluateEntityLod,
  recordEntityLod,
  resetEntityLodCounters,
  shouldUpdateEntityAnimation,
} from '../render/entityLod';
import { ModelManifest, ModelRegistry } from '../render/modelRegistry';
import { resolveQualityPreset } from '../render/qualityPresets';
import {
  MadrasVehicleArchetype,
  ThreeModelFactory,
} from '../render/threeModels';
import {
  applyVehicleDamageVisuals,
  computeVehicleDamageTier,
} from '../render/vehicleRig';
import type { VehicleKind } from '../types';

function loadPublicManifest(): ModelManifest {
  const manifestPath = resolve(process.cwd(), 'public/models/manifest.json');
  return JSON.parse(readFileSync(manifestPath, 'utf-8')) as ModelManifest;
}

function makeTestFactory(): ThreeModelFactory {
  return new ThreeModelFactory(new THREE.Texture() as unknown as THREE.CanvasTexture);
}

describe('Stage 2: Canonical 1987 Madras GLB Asset Catalog & Manifest Parity', () => {
  it('defines all 16 canonical assets and matches /public/models/manifest.json 1:1', () => {
    expect(MADRAS_ASSET_CATALOG.length).toBe(16);

    const manifest = loadPublicManifest();
    expect(manifest.version).toBe(3);
    expect(manifest.unitsPerMeter).toBe(13.5);

    const report = validateManifestAgainstCatalog(manifest);
    expect(report.valid).toBe(true);
    expect(report.totalCatalogAssets).toBe(16);
    expect(report.matchedAssets).toBe(16);
    expect(report.missingIds).toEqual([]);
    expect(report.urlMismatches).toEqual([]);
    expect(report.extraIds).toEqual([]);
    // Offline-first guarantee: only entries whose GLBs actually exist in public/models/ are available: true
    expect(report.availableAssets).toBe(3);
    for (const entry of Object.values(manifest.assets)) {
      if (entry.available) {
        const diskPath = resolve(process.cwd(), 'public', entry.url.replace(/^\//, ''));
        expect(readFileSync(diskPath).subarray(0, 4).toString('utf8')).toBe('glTF');
      }
    }
  });

  it('resolves all 12 Madras vehicle archetypes & character variants to canonical IDs and normalizes legacy _1987 aliases', () => {
    const archetypes: MadrasVehicleArchetype[] = [
      'ambassador',
      'padmini',
      'maruti800',
      'auto_rickshaw',
      'chetak_scooter',
      'enfield_bullet',
      'contessa',
      'police_jeep',
      'mtc_bus',
      'tata_lorry',
      'swat_van',
      'speedboat',
    ];
    for (const arch of archetypes) {
      const id = resolveVehicleAssetId(arch);
      expect(MADRAS_ASSET_BY_ID[id]).toBeDefined();
      expect(MADRAS_ASSET_BY_ID[id].category).toBe('vehicle');
    }

    expect(resolveCharacterAssetId('kai')).toBe('char_kai');
    expect(resolveCharacterAssetId('kai_amber')).toBe('char_kai');
    expect(resolveCharacterAssetId('kai_stealth')).toBe('char_kai');
    expect(resolveCharacterAssetId('police')).toBe('char_tn_police');
    expect(resolveCharacterAssetId('civilian_a')).toBe('char_madras_citizen');
    expect(resolveCharacterAssetId('boss_rathnavel')).toBe('char_madras_citizen');

    // Backward-compatible legacy alias normalization
    expect(normalizeAssetId('vehicle_ambassador_1987')).toBe('vehicle_ambassador');
    expect(normalizeAssetId('vehicle_bajaj_auto_1987')).toBe('vehicle_bajaj_auto');
    expect(normalizeAssetId('vehicle_ambassador')).toBe('vehicle_ambassador');
  });

  it('validates GLB node contracts for vehicles, characters, and heritage landmarks', () => {
    const validCar = validateGlbNodeContract('vehicle_ambassador', [
      'body_chassis',
      'glass_windshield',
      'headlight_L',
      'brakelight_R',
      'wheel_FL',
      'wheel_FR',
      'wheel_RL',
      'wheel_RR',
    ]);
    expect(validCar.valid).toBe(true);
    expect(validCar.missingTokens).toEqual([]);

    const brokenCar = validateGlbNodeContract('vehicle_ambassador_1987', [
      'body_chassis',
      'wheel_FL',
    ]);
    expect(brokenCar.valid).toBe(false);
    expect(brokenCar.missingTokens).toContain('wheel_rr');
    expect(brokenCar.missingTokens).toContain('headlight');

    const validChar = validateGlbNodeContract('char_kai', ['Hips', 'Spine', 'Head', 'hand_R']);
    expect(validChar.valid).toBe(true);

    const validDome = validateGlbNodeContract('landmark_indo_saracenic_dome', [
      'Dome_Drum',
      'Dome_Cupola',
      'Dome_Finial',
    ]);
    expect(validDome.valid).toBe(true);
  });

  it('hot-swaps already-spawned procedural rigs when a GLB asset registers asynchronously', () => {
    const registry = new ModelRegistry();
    const factory = makeTestFactory();
    const listener = vi.fn();
    const unsubscribe = registry.onAssetLoaded(listener);

    // 1. Spawn procedural fallback first (before GLB loads)
    const rig = registry.resolveSync('vehicle_ambassador', () =>
      factory.createVehicle('rusty_sedan', true, 101)
    );
    expect(rig.glbRoot).toBeNull();
    expect(registry.getPipelineStats().loadedCount).toBe(0);
    expect(registry.getPipelineStats().totalCatalogCount).toBe(16);

    // 2. Simulate async GLB completion (using legacy alias to verify normalization too)
    const mockGlb = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 0.8, 4.2),
      new THREE.MeshStandardMaterial({ color: 0x336699 })
    );
    body.name = 'body_chassis';
    const wheelFl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 0.2, 8),
      new THREE.MeshStandardMaterial({ color: 0x111111 })
    );
    wheelFl.name = 'wheel_FL';
    mockGlb.add(body, wheelFl);

    registry.registerLoadedAsset('vehicle_ambassador_1987', mockGlb);
    expect(listener).toHaveBeenCalledWith('vehicle_ambassador');
    expect(registry.getPipelineStats().loadedCount).toBe(1);

    // 3. Hot-swap into the already-spawned rig without double-rendering procedural body
    const swapped = registry.applyCachedAssetToRig('vehicle_ambassador', rig);
    expect(swapped).toBe(true);
    expect(rig.glbRoot).toBeDefined();
    expect(rig.wheels.length).toBe(1);
    expect(rig.frontWheelPivots.length).toBe(1);
    // Preserved attachment: seated RHD driver silhouette survives swap
    expect(rig.bodyPivot.children.some((c) => c.name === 'driver_silhouette')).toBe(true);

    unsubscribe();
    registry.dispose();
    factory.dispose();
  });
});

describe('Stage 2: Procedural Entity LODs, Hysteresis & Staggered Animation Cadence', () => {
  it('classifies vehicle & character distances cleanly across LOD0 -> LOD1 -> LOD2 -> LOD3', () => {
    // Vehicle base thresholds (scale 1.0): LOD1=560 wu, LOD2=1180 wu, Cull=2350 wu
    expect(evaluateEntityLod(200 * 200, 'vehicle', 1.0, 0)).toBe(0);
    expect(evaluateEntityLod(700 * 700, 'vehicle', 1.0, 0)).toBe(1);
    expect(evaluateEntityLod(1400 * 1400, 'vehicle', 1.0, 0)).toBe(2);
    expect(evaluateEntityLod(2600 * 2600, 'vehicle', 1.0, 0)).toBe(3);

    // Character base thresholds (scale 1.0): LOD1=420 wu, LOD2=860 wu, Cull=1650 wu
    expect(evaluateEntityLod(150 * 150, 'character', 1.0, 0)).toBe(0);
    expect(evaluateEntityLod(550 * 550, 'character', 1.0, 0)).toBe(1);
    expect(evaluateEntityLod(1050 * 1050, 'character', 1.0, 0)).toBe(2);
    expect(evaluateEntityLod(1900 * 1900, 'character', 1.0, 0)).toBe(3);
  });

  it('applies ±6% hysteresis deadband at LOD boundaries to prevent distance popping', () => {
    // Vehicle LOD0->LOD1 base threshold at scale 1.0 is 560 wu
    // Staying at LOD0 slightly past 560 wu (580 wu < 560*1.06=593.6 wu) holds LOD0
    expect(evaluateEntityLod(580 * 580, 'vehicle', 1.0, 0)).toBe(0);
    // Past upper hysteresis band (605 wu > 593.6 wu) promotes to LOD1
    expect(evaluateEntityLod(605 * 605, 'vehicle', 1.0, 0)).toBe(1);
    // Coming back slightly below 560 wu (540 wu > 560*0.94=526.4 wu) holds LOD1
    expect(evaluateEntityLod(540 * 540, 'vehicle', 1.0, 1)).toBe(1);
    // Below lower hysteresis band (515 wu < 526.4 wu) returns cleanly to LOD0
    expect(evaluateEntityLod(515 * 515, 'vehicle', 1.0, 1)).toBe(0);
  });

  it('staggers animation updates deterministically (100% LOD0, 50% LOD1, 25% LOD2, 0% LOD3)', () => {
    let lod0Count = 0;
    let lod1Count = 0;
    let lod2Count = 0;
    let lod3Count = 0;
    for (let f = 0; f < 60; f++) {
      if (shouldUpdateEntityAnimation(0, f, 7)) lod0Count++;
      if (shouldUpdateEntityAnimation(1, f, 7)) lod1Count++;
      if (shouldUpdateEntityAnimation(2, f, 7)) lod2Count++;
      if (shouldUpdateEntityAnimation(3, f, 7)) lod3Count++;
    }
    expect(lod0Count).toBe(60);
    expect(lod1Count).toBe(30);
    expect(lod2Count).toBe(15);
    expect(lod3Count).toBe(0);
  });

  it('toggles pre-cached lodDetailMeshes, shadowCasters & visibility cleanly with dirty checking', () => {
    const factory = makeTestFactory();
    const rig = factory.createVehicle('rusty_sedan', true, 5);
    expect(rig.currentLod).toBe(0);
    expect(rig.lodDetailMeshes.length).toBeGreaterThan(0);
    expect(rig.shadowCasters.length).toBeGreaterThan(0);

    // Repeat call with unchanged LOD0 is a fast zero-write no-op
    expect(applyProceduralLodToRig(rig, 0, true)).toBe(false);

    // LOD1: visible, fine detail meshes hidden, shadows still enabled
    expect(applyProceduralLodToRig(rig, 1, true)).toBe(true);
    expect(rig.group.visible).toBe(true);
    expect(rig.lodDetailMeshes.every((m) => !m.visible)).toBe(true);
    expect(rig.shadowCasters.every((m) => m.castShadow)).toBe(true);

    // LOD2: visible, detail meshes hidden, shadows disabled
    expect(applyProceduralLodToRig(rig, 2, true)).toBe(true);
    expect(rig.group.visible).toBe(true);
    expect(rig.shadowCasters.every((m) => !m.castShadow)).toBe(true);

    // LOD3: culled
    expect(applyProceduralLodToRig(rig, 3, true)).toBe(true);
    expect(rig.group.visible).toBe(false);

    // Return to LOD0 restores visibility, detail meshes, and shadows
    expect(applyProceduralLodToRig(rig, 0, true)).toBe(true);
    expect(rig.group.visible).toBe(true);
    expect(rig.lodDetailMeshes.every((m) => m.visible)).toBe(true);
    expect(rig.shadowCasters.every((m) => m.castShadow)).toBe(true);

    // Counters track all tiers cleanly with zero allocations
    const counters = createEntityLodCounters();
    recordEntityLod(counters, 0);
    recordEntityLod(counters, 1);
    recordEntityLod(counters, 2);
    recordEntityLod(counters, 3);
    expect(counters).toEqual({ lod0: 1, lod1: 1, lod2: 1, culled: 1 });
    resetEntityLodCounters(counters);
    expect(counters).toEqual({ lod0: 0, lod1: 0, lod2: 0, culled: 0 });

    factory.dispose();
  });
});

describe('Stage 2: Progressive Vehicle Damage, Seated RHD Drivers & Quality Tier Gates', () => {
  it('computes 4 deterministic damage tiers and lazily clones glassMat without mutating intact cars', () => {
    expect(computeVehicleDamageTier(1.0)).toBe(0);
    expect(computeVehicleDamageTier(0.65)).toBe(1);
    expect(computeVehicleDamageTier(0.35)).toBe(2);
    expect(computeVehicleDamageTier(0.15)).toBe(3);

    const factory = makeTestFactory();
    const intactCar = factory.createVehicle('rusty_sedan', true, 10);
    const damagedCar = factory.createVehicle('rusty_sedan', true, 11);
    const sharedGlassRef = intactCar.glassMat;
    expect(damagedCar.glassMat).toBe(sharedGlassRef);

    // Tier 0 -> intact glass stays shared
    applyVehicleDamageVisuals(damagedCar, 0.95, 10.0, 11, true, true);
    expect(damagedCar.damageTier).toBe(0);
    expect(damagedCar.glassClonedForDamage).toBe(false);
    expect(damagedCar.glassMat).toBe(sharedGlassRef);

    // Tier 2 -> glassMat lazily cloned & frosted, intactCar's shared glass untouched
    applyVehicleDamageVisuals(damagedCar, 0.30, 10.0, 11, true, true);
    expect(damagedCar.damageTier).toBe(2);
    expect(damagedCar.glassClonedForDamage).toBe(true);
    expect(damagedCar.glassMat).not.toBe(sharedGlassRef);
    expect(damagedCar.glassMat.roughness).toBeGreaterThan(0.3);
    expect(intactCar.glassMat.roughness).toBeLessThan(0.1);

    // Tier 3 -> headlights die deterministically & chassis darkens
    const intactLuma =
      intactCar.baseColor.r + intactCar.baseColor.g + intactCar.baseColor.b;
    applyVehicleDamageVisuals(damagedCar, 0.10, 10.0, 11, true, true);
    expect(damagedCar.damageTier).toBe(3);
    const wreckedLuma =
      damagedCar.chassisMat.color.r + damagedCar.chassisMat.color.g + damagedCar.chassisMat.color.b;
    expect(wreckedLuma).toBeLessThan(intactLuma);
    expect(damagedCar.headlightCones.every((c) => !c.visible)).toBe(true);

    if (damagedCar.glassClonedForDamage) damagedCar.glassMat.dispose();
    factory.dispose();
  });

  it('builds a positioned seated RHD driverGroup on every vehicle kind', () => {
    const factory = makeTestFactory();
    const kinds: VehicleKind[] = [
      'rusty_sedan',
      'auto_rickshaw',
      'taxi',
      'sports_coupe',
      'police_cruiser',
      'armoured_van',
      'scooter',
      'gold_truck',
      'speedboat',
    ];
    for (let i = 0; i < kinds.length; i++) {
      const rig = factory.createVehicle(kinds[i], true, i + 1);
      expect(rig.driverGroup).toBeDefined();
      expect(rig.driverGroup.name).toBe('driver_silhouette');
      expect(rig.driverGroup.children.length).toBeGreaterThanOrEqual(5);
      // 4-wheel Madras vehicles seat driver on the Indian Right-Hand-Drive (+Z) side
      if (
        kinds[i] === 'rusty_sedan' ||
        kinds[i] === 'taxi' ||
        kinds[i] === 'sports_coupe' ||
        kinds[i] === 'police_cruiser' ||
        kinds[i] === 'armoured_van' ||
        kinds[i] === 'gold_truck'
      ) {
        expect(rig.driverGroup.position.z).toBeGreaterThan(0);
      }
    }
    factory.dispose();
  });

  it('gates Stage 2 features per quality tier so Low & Software-GL remain lightweight', () => {
    const soft = resolveQualityPreset('high', true, 8);
    expect(soft.entityLodScale).toBe(0.55);
    expect(soft.vehicleDamageVisualsEnabled).toBe(false);
    expect(soft.seatedDriversEnabled).toBe(false);

    const low = resolveQualityPreset('low', false, 8);
    expect(low.entityLodScale).toBe(0.55);
    expect(low.vehicleDamageVisualsEnabled).toBe(false);
    expect(low.seatedDriversEnabled).toBe(false);

    const med = resolveQualityPreset('medium', false, 8);
    expect(med.entityLodScale).toBe(0.8);
    expect(med.vehicleDamageVisualsEnabled).toBe(true);
    expect(med.seatedDriversEnabled).toBe(true);

    const high = resolveQualityPreset('high', false, 8);
    expect(high.entityLodScale).toBe(1.0);
    expect(high.vehicleDamageVisualsEnabled).toBe(true);
    expect(high.seatedDriversEnabled).toBe(true);

    const ultra = resolveQualityPreset('ultra', false, 8);
    expect(ultra.entityLodScale).toBe(1.35);
    expect(ultra.vehicleDamageVisualsEnabled).toBe(true);
    expect(ultra.seatedDriversEnabled).toBe(true);
  });
});
