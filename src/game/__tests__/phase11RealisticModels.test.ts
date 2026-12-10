import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  applyCharacterGlbVariant,
  ModelRegistry,
} from '../render/modelRegistry';
import {
  resolveCharacterVariation,
  resolveVehicleArchetype,
  ThreeModelFactory,
} from '../render/threeModels';
import {
  CharacterAnimController,
  computeGlbClipTimeScale,
  createCharacterAnimData,
  stepCharacterAnimation,
} from '../render/characterRig';
import {
  applyVehicleWetPaint,
  createVehicleSuspensionState,
  stepVehicleSuspension,
  VehicleKinematicsResult,
} from '../render/vehicleRig';
import {
  createCarFlakeNormalMap,
  createClothNormalMap,
  createTireTreadNormalMap,
} from '../render/threeMaterials';
import { VehicleKind } from '../types';

function makeDummyTexture(): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture({ width: 16, height: 16 } as unknown as HTMLCanvasElement);
  return tex;
}

describe('Phase 11 — Realistic 3D Madras Characters, Vehicles & GLB Pipeline', () => {
  it('ModelRegistry.resolveSync() replaces procedural vehicle meshes, never double-renders, and binds wheels/lights/glass', () => {
    const factory = new ThreeModelFactory(makeDummyTexture());
    const registry = new ModelRegistry();

    // Create a mock vehicle GLB with LOD0 + LOD1, 4 named wheels, headlight, brakelight, indicator, and glass
    const lod0 = new THREE.Group();
    const chassis = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 0.7, 4.2),
      new THREE.MeshStandardMaterial({ color: 0x334455 })
    );
    chassis.name = 'body_chassis';
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 0.5, 1.8),
      new THREE.MeshStandardMaterial({ color: 0x112233 })
    );
    glass.name = 'glass_windshield';
    const hl = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.2, 0.1),
      new THREE.MeshStandardMaterial({ color: 0xffffff })
    );
    hl.name = 'headlight_L';
    const bl = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.2, 0.1),
      new THREE.MeshStandardMaterial({ color: 0xaa0000 })
    );
    bl.name = 'brakelight_L';
    const ind = new THREE.Mesh(
      new THREE.BoxGeometry(0.15, 0.15, 0.1),
      new THREE.MeshStandardMaterial({ color: 0xffaa00 })
    );
    ind.name = 'indicator_L';

    const wFL = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.2), new THREE.MeshStandardMaterial());
    wFL.name = 'wheel_FL';
    const wFR = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.2), new THREE.MeshStandardMaterial());
    wFR.name = 'wheel_FR';
    const wRL = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.2), new THREE.MeshStandardMaterial());
    wRL.name = 'wheel_RL';
    const wRR = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.2), new THREE.MeshStandardMaterial());
    wRR.name = 'wheel_RR';

    lod0.add(chassis, glass, hl, bl, ind, wFL, wFR, wRL, wRR);

    const lod1 = new THREE.Group();
    const lowChassis = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.7, 4.2), new THREE.MeshStandardMaterial());
    lowChassis.name = 'body_low';
    lod1.add(lowChassis);

    registry.registerLoadedAsset('vehicle_ambassador_1987', lod0, {
      lod1,
      lodDistances: [0, 380, 820],
      category: 'vehicle',
    });

    const rig = registry.resolveSync('vehicle_ambassador_1987', () =>
      factory.createVehicle('rusty_sedan', true, 0)
    );

    expect(rig.isGlbReplaced).toBe(true);
    // Procedural root must be hidden & detached so procedural + GLB NEVER double-render
    expect(rig.proceduralRoot.visible).toBe(false);
    expect(rig.proceduralRoot.parent).toBeNull();
    // Gameplay attachments stay intact
    expect(rig.group.getObjectByName('contact_shadow')).toBeTruthy();
    expect(rig.bodyPivot.getObjectByName('headlight_cones')).toBeTruthy();
    // Multi-LOD GLB wraps in THREE.LOD
    expect((rig.glbRoot as THREE.LOD).isLOD).toBe(true);
    // Wheels bound cleanly for spin & front steering
    expect(rig.wheels.length).toBe(4);
    expect(rig.frontWheelPivots.length).toBe(2);
    // Glass upgraded to translucent clearcoat physical material
    const clonedGlass = rig.bodyPivot.getObjectByName('glass_windshield') as THREE.Mesh;
    expect((clonedGlass.material as THREE.MeshPhysicalMaterial).transparent).toBe(true);

    registry.dispose();
    factory.dispose();
  });

  it('ModelRegistry clones skinned characters via SkeletonUtils and attaches AnimationMixer + variant colors', () => {
    const factory = new ThreeModelFactory(makeDummyTexture());
    const registry = new ModelRegistry();

    // Build minimal skinned character GLB with walk/idle clips
    const charGlb = new THREE.Group();
    const rootBone = new THREE.Bone();
    rootBone.name = 'Hips';
    const handBone = new THREE.Bone();
    handBone.name = 'hand_R';
    rootBone.add(handBone);

    const geo = new THREE.BoxGeometry(0.4, 1.7, 0.3);
    const vCount = geo.attributes.position.count;
    const skinIndices = new Uint16Array(vCount * 4);
    const skinWeights = new Float32Array(vCount * 4);
    for (let i = 0; i < vCount; i++) {
      skinWeights[i * 4] = 1;
    }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));

    const shirtMat = new THREE.MeshStandardMaterial({ name: 'shirt_mat', color: 0xffffff });
    const skinned = new THREE.SkinnedMesh(geo, shirtMat);
    skinned.name = 'madras_citizen_mesh';
    const skeleton = new THREE.Skeleton([rootBone, handBone]);
    skinned.add(rootBone);
    skinned.bind(skeleton);
    charGlb.add(skinned);

    const idleClip = new THREE.AnimationClip('idle', 1.0, []);
    const walkClip = new THREE.AnimationClip('walk', 1.0, []);

    registry.registerLoadedAsset('char_madras_citizen', charGlb, {
      animations: [idleClip, walkClip],
      category: 'character',
    });

    const rigA = registry.resolveSync(
      'char_madras_citizen',
      () => factory.createCharacter('civilian_a', false, true, 12),
      { shirtHex: 0xc97b42, heightScale: 1.05 }
    );
    const rigB = registry.resolveSync(
      'char_madras_citizen',
      () => factory.createCharacter('civilian_a', false, true, 99),
      { shirtHex: 0x2e7a6d, heightScale: 0.95 }
    );

    expect(rigA.isGlbReplaced).toBe(true);
    expect(rigA.proceduralRoot.visible).toBe(false);
    expect(rigA.glbMixer).toBeInstanceOf(THREE.AnimationMixer);
    expect(rigA.glbClips?.length).toBe(2);
    // Independent clones (different glbRoot instances and weapon socket reparented to hand_R)
    expect(rigA.glbRoot).not.toBe(rigB.glbRoot);
    expect(rigA.weaponGroup.parent?.name).toBe('hand_R');

    // Step animation controller on GLB rig -> plays walk clip with speed-matched timeScale
    const ctrl = new CharacterAnimController();
    const state = ctrl.applyToRig(rigA, {
      speed: 82,
      walkCycle: 1.2,
      worldTime: 2.0,
      entityId: 12,
      isDodging: false,
      meleeSwingTimer: 0,
      shootAnimTimer: 0,
      hitFlash: 0,
      isPanicking: false,
      isCallingPolice: false,
      hasUmbrella: false,
      dt: 0.016,
    });
    expect(state.state).toBe('walk');
    expect(state.activeGlbClipName).toBe('walk');
    expect(computeGlbClipTimeScale('walk', 78)).toBeCloseTo(1.0, 2);

    // Height scale clamping within +-6%
    const testObj = new THREE.Group();
    applyCharacterGlbVariant(testObj, { heightScale: 1.5 });
    expect(testObj.scale.y).toBeCloseTo(1.06, 3);

    registry.dispose();
    factory.dispose();
  });

  it('deterministically produces varied Madras outfits, hair styles, skin tones, and +-6% height scaling', () => {
    const outfits = new Set<string>();
    const hairs = new Set<string>();
    const skins = new Set<string>();

    for (let id = 1; id <= 80; id++) {
      const vA = resolveCharacterVariation(id, id % 2 === 0 ? 'civilian_a' : 'civilian_b', false);
      const vRepeat = resolveCharacterVariation(id, id % 2 === 0 ? 'civilian_a' : 'civilian_b', false);
      expect(vA).toEqual(vRepeat); // 100% deterministic
      expect(vA.heightScale).toBeGreaterThanOrEqual(0.94);
      expect(vA.heightScale).toBeLessThanOrEqual(1.06);
      outfits.add(vA.outfitStyle);
      hairs.add(vA.hairStyle);
      skins.add(vA.skinHex);
    }

    const policeVar = resolveCharacterVariation(5, 'police', false);
    expect(policeVar.outfitStyle).toBe('khaki_police');
    expect(policeVar.hairStyle).toBe('police_cap');

    expect(outfits.has('lungi')).toBe(true);
    expect(outfits.has('saree')).toBe(true);
    expect(outfits.has('bush_shirt')).toBe(true);
    expect(outfits.has('auto_driver_khaki')).toBe(true);
    expect(hairs.size).toBeGreaterThanOrEqual(4);
    expect(skins.size).toBeGreaterThanOrEqual(4);
  });

  it('builds all 10 1987 Madras vehicle silhouettes with translucent glass, clearcoat paint, wet reflection modulation, and turn indicators', () => {
    const factory = new ThreeModelFactory(makeDummyTexture(), {
      clothNormalMap: createClothNormalMap(1),
      carFlakeNormalMap: createCarFlakeNormalMap(1),
      tireTreadNormalMap: createTireTreadNormalMap(1),
    });

    const archetypesSeen = new Set<string>();
    const allKinds: VehicleKind[] = [
      'rusty_sedan',
      'taxi',
      'sports_coupe',
      'police_cruiser',
      'auto_rickshaw',
      'scooter',
      'armoured_van',
      'gold_truck',
      'speedboat',
    ];

    for (const kind of allKinds) {
      for (let seed = 0; seed < 12; seed++) {
        const arch = resolveVehicleArchetype(kind, seed);
        if (archetypesSeen.has(arch)) continue;
        archetypesSeen.add(arch);

        const rig = factory.createVehicle(kind, true, seed);
        expect(rig.archetype).toBe(arch);
        expect(rig.glassMat.transparent).toBe(true);
        expect(rig.glassMat.opacity).toBeCloseTo(0.35, 2);
        expect(rig.chassisMat.clearcoat).toBeGreaterThanOrEqual(0.75);

        // Dynamic wet monsoon paint reflections lower roughness & increase clearcoat
        const dryRough = rig.chassisMat.roughness;
        applyVehicleWetPaint(rig, 1.0);
        expect(rig.chassisMat.roughness).toBeLessThan(dryRough);
        expect(rig.chassisMat.clearcoat).toBeGreaterThanOrEqual(0.95);
      }
    }

    // Verify all 10 signature 1987 Madras silhouettes were built
    for (const expected of [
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
    ]) {
      expect(archetypesSeen.has(expected)).toBe(true);
    }

    // Turn indicator triggers when actively turning a car
    const susp = createVehicleSuspensionState(0);
    const res: VehicleKinematicsResult = {
      pitch: 0,
      roll: 0,
      heaveOffset: 0,
      steerAngle: 0,
      isBraking: false,
      isReversing: false,
      accel: 0,
    };
    let ang = 0;
    for (let i = 0; i < 12; i++) {
      ang -= 0.06; // turning right
      stepVehicleSuspension(
        susp,
        {
          kind: 'rusty_sedan',
          signedSpeed: 120,
          angle: ang,
          hpRatio: 1,
          isBoat: false,
          inAir: false,
          worldTime: i * 0.02,
          vehicleId: 7,
          dt: 0.02,
        },
        res
      );
    }
    expect(res.indicatorDir).toBe(-1);

    factory.dispose();
  });

  it('produces natural pelvis & shoulder counter-rotation during walking animation', () => {
    const data = createCharacterAnimData();
    for (let i = 0; i < 15; i++) {
      stepCharacterAnimation(data, {
        speed: 95,
        walkCycle: 0.8 + i * 0.02,
        worldTime: i * 0.02,
        entityId: 4,
        isDodging: false,
        meleeSwingTimer: 0,
        shootAnimTimer: 0,
        hitFlash: 0,
        isPanicking: false,
        isCallingPolice: false,
        hasUmbrella: false,
        dt: 0.02,
      });
    }
    // Pelvis and shoulders twist in opposite directions during stride
    expect(data.pelvisYaw * data.shoulderYaw).toBeLessThan(0);
  });
});
