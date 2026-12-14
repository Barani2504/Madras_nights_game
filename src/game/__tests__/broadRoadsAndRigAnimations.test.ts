import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  CharacterAnimController,
  createCharacterAnimData,
  evaluateWeaponKinematics,
  stepCharacterAnimation,
  type WeaponKinematicsStep,
} from '../render/characterRig';
import { ThreeModelFactory } from '../render/threeModels';
import {
  computeVehicleGearAndRpm,
  VehicleSuspensionController,
  type VehicleDrivetrainReadout,
} from '../render/vehicleRig';
import { ELEVATED_DECKS } from '../world/terrainHeight';
import { BUILDINGS, CORE_ROADS, PROCEDURAL_ROADS, ROADS } from '../worldData';

function makeDummyShadowTex(): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(undefined as unknown as HTMLCanvasElement);
  return tex;
}

describe('Broadened Roads, Blended Human/Gun Rigs & Car Cockpit Kinematics', () => {
  it('broadens procedural arterials, collectors, alleys, bridges, and core avenues with zero building overlap', () => {
    const arterials = PROCEDURAL_ROADS.filter((r) => r.roadClass === 'arterial');
    const collectors = PROCEDURAL_ROADS.filter((r) => r.roadClass === 'collector');
    const alleys = PROCEDURAL_ROADS.filter((r) => r.roadClass === 'alley');

    expect(arterials.length).toBeGreaterThan(10);
    for (const r of arterials) {
      const width = r.orientation === 'h' ? r.h : r.w;
      expect(width).toBeGreaterThanOrEqual(184);
    }
    for (const r of collectors) {
      const width = r.orientation === 'h' ? r.h : r.w;
      expect(width).toBeGreaterThanOrEqual(120);
    }
    for (const r of alleys) {
      const width = r.orientation === 'h' ? r.h : r.w;
      expect(width).toBeGreaterThanOrEqual(80);
    }

    // All 10 bridges/flyovers match the broadened arterials (>= 188 wu; Napier >= 200 wu)
    for (const d of ELEVATED_DECKS) {
      const deckW = d.orientation === 'h' ? d.h : d.w;
      expect(deckW).toBeGreaterThanOrEqual(188);
    }
    const napier = ELEVATED_DECKS.find((d) => d.id === 'napier_bridge');
    expect(napier?.w).toBeGreaterThanOrEqual(200);

    // Core avenues are broadened (>= 124 wu promenade/pier, >= 148 wu streets)
    const mainCoreAves = CORE_ROADS.filter(
      (r) => r.name !== 'Marina Promenade' && r.name !== 'Lighthouse Pier'
    );
    expect(mainCoreAves.length).toBeGreaterThanOrEqual(12);
    for (const r of mainCoreAves) {
      const width = r.orientation === 'h' ? r.h : r.w;
      expect(width).toBeGreaterThanOrEqual(148);
    }

    // Zero building overlaps any road across the entire expanded map
    let overlaps = 0;
    for (const b of BUILDINGS) {
      for (const r of ROADS) {
        if (r.roadClass === 'flyover' || r.roadClass === 'bridge') continue;
        if (b.x < r.x + r.w && b.x + b.w > r.x && b.y < r.y + r.h && b.y + b.h > r.y) {
          overlaps++;
        }
      }
    }
    expect(overlaps).toBe(0);
  });

  it('mounts weapons onto articulated rightHandSocket with multi-part 3D gun sub-meshes & motion trails', () => {
    const factory = new ThreeModelFactory(makeDummyShadowTex());
    const rig = factory.createCharacter('kai', false, true, 1);

    expect(rig.rightHandSocket).toBeDefined();
    expect(rig.rightHandSocket?.parent).toBe(rig.rightElbow);
    expect(rig.weaponGroup.parent).toBe(rig.rightHandSocket);
    expect(rig.weaponSlideMesh).toBeDefined();
    expect(rig.weaponSmgBoltMesh).toBeDefined();
    expect(rig.weaponShotgunPumpMesh).toBeDefined();
    expect(rig.weaponMuzzleFlash).toBeDefined();
    expect(rig.meleeTrailMesh).toBeDefined();

    // Multi-part 3D guns have sculpted receivers, barrels, grips, sights, and moving sub-parts
    expect(rig.weaponMeshes.pistol.children.length).toBeGreaterThanOrEqual(6);
    expect(rig.weaponMeshes.smg.children.length).toBeGreaterThanOrEqual(8);
    expect(rig.weaponMeshes.shotgun.children.length).toBeGreaterThanOrEqual(8);
    expect(rig.weaponMeshes.grenade?.children.length).toBeGreaterThanOrEqual(3);

    factory.updateCharacterWeaponVisual(rig, 'shotgun');
    expect(rig.weaponMeshes.shotgun.visible).toBe(true);
    expect(rig.weaponMuzzleFlash?.position.x).toBeGreaterThan(12);

    factory.updateCharacterWeaponVisual(rig, 'grenade');
    expect(rig.weaponMeshes.grenade?.visible).toBe(true);
    expect(rig.weaponMeshes.throwable.visible).toBe(false);

    factory.dispose();
  });

  it('evaluates deterministic weapon recoil, slide blowback, shotgun pump cycle, equip dip & melee arc', () => {
    const out: WeaponKinematicsStep = {
      weaponKickBack: 0,
      weaponPitchKick: 0,
      slideBlowback: 0,
      pumpOffset: 0,
      equipDipRad: 0,
      muzzleFlashScale: 0,
      meleeTrailOpacity: 0,
    };

    // Pistol firing: crisp slide blowback & muzzle flash
    evaluateWeaponKinematics('pistol', 1.0, 0, 0, 0.04, 0, out);
    expect(out.slideBlowback).toBeGreaterThan(1.2);
    expect(out.weaponKickBack).toBeGreaterThan(0.7);
    expect(out.muzzleFlashScale).toBeGreaterThan(0.7);
    expect(out.pumpOffset).toBe(0);

    // Shotgun mid-pump cycle: wooden forend slides back cleanly
    evaluateWeaponKinematics('shotgun', 0.3, 0.14, 0, 0, 0, out);
    expect(out.pumpOffset).toBeGreaterThan(2.0);
    expect(out.muzzleFlashScale).toBe(0);

    // Weapon equip dip smoothly dips mid-transition
    evaluateWeaponKinematics('smg', 0, 0, 0.12, 0, 0, out);
    expect(out.equipDipRad).toBeGreaterThan(0.7);

    // Pipe melee swing activates curved swing-arc trail
    evaluateWeaponKinematics('pipe', 0, 0, 0, 0, 0.1, out);
    expect(out.meleeTrailOpacity).toBeGreaterThan(0.5);
  });

  it('blends two-handed aiming, shotgun pump left-arm pull, weapon draw & alternating melee combos smoothly', () => {
    const factory = new ThreeModelFactory(makeDummyShadowTex());
    const rig = factory.createCharacter('kai', false, true, 7);
    const ctrl = new CharacterAnimController();

    // Switch from fists to shotgun and fire -> triggers equip dip, muzzle flash, recoil & pump cycle
    let st = ctrl.applyToRig(rig, {
      speed: 0,
      walkCycle: 0,
      worldTime: 1.0,
      entityId: 7,
      isDodging: false,
      meleeSwingTimer: 0,
      shootAnimTimer: 0.22,
      hitFlash: 0,
      isPanicking: false,
      isCallingPolice: false,
      hasUmbrella: false,
      twoHandedWeapon: true,
      weaponId: 'shotgun',
      isAiming: true,
      dt: 0.016,
    });
    expect(st.muzzleFlashScale).toBeGreaterThan(0.8);
    expect(st.pumpCycleTimer).toBeGreaterThan(0.25);

    // Step forward into mid-pump cycle -> shotgun forend & left arm pull rearward
    for (let i = 0; i < 12; i++) {
      st = ctrl.applyToRig(rig, {
        speed: 0,
        walkCycle: 0,
        worldTime: 1.0 + (i + 1) * 0.016,
        entityId: 7,
        isDodging: false,
        meleeSwingTimer: 0,
        shootAnimTimer: Math.max(0, 0.22 - (i + 1) * 0.016),
        hitFlash: 0,
        isPanicking: false,
        isCallingPolice: false,
        hasUmbrella: false,
        twoHandedWeapon: true,
        weaponId: 'shotgun',
        isAiming: true,
        dt: 0.016,
      });
    }
    expect(st.pumpOffset).toBeGreaterThan(1.0);
    expect(st.leftArmY).toBeLessThan(-0.3); // Left arm adducted across chest to grip forend
    expect(rig.weaponShotgunPumpMesh!.position.x).toBeLessThan(6.0);

    // Alternating melee combos flip comboParity between consecutive strikes
    const data = createCharacterAnimData();
    stepCharacterAnimation(data, {
      speed: 0,
      walkCycle: 0,
      worldTime: 2.0,
      entityId: 9,
      isDodging: false,
      meleeSwingTimer: 0.2,
      shootAnimTimer: 0,
      hitFlash: 0,
      isPanicking: false,
      isCallingPolice: false,
      hasUmbrella: false,
      weaponId: 'pipe',
      dt: 0.016,
    });
    const firstParity = data.comboParity;
    stepCharacterAnimation(data, {
      speed: 0,
      walkCycle: 0,
      worldTime: 2.3,
      entityId: 9,
      isDodging: false,
      meleeSwingTimer: 0,
      shootAnimTimer: 0,
      hitFlash: 0,
      isPanicking: false,
      isCallingPolice: false,
      hasUmbrella: false,
      weaponId: 'pipe',
      dt: 0.016,
    });
    stepCharacterAnimation(data, {
      speed: 0,
      walkCycle: 0,
      worldTime: 2.35,
      entityId: 9,
      isDodging: false,
      meleeSwingTimer: 0.2,
      shootAnimTimer: 0,
      hitFlash: 0,
      isPanicking: false,
      isCallingPolice: false,
      hasUmbrella: false,
      weaponId: 'pipe',
      dt: 0.016,
    });
    expect(data.comboParity).not.toBe(firstParity);

    factory.dispose();
  });

  it('computes 5-speed transmission gears, RPM redline, and forward seated driver steering kinematics', () => {
    const out: VehicleDrivetrainReadout = { gear: 'N', gearIndex: 0, rpmPct: 0, isRedline: false };

    // Idle neutral
    computeVehicleGearAndRpm(0, 140, false, false, 1, false, out);
    expect(out.gear).toBe('N');
    expect(out.rpmPct).toBeCloseTo(0.12, 2);

    // Reverse
    computeVehicleGearAndRpm(22, 140, true, false, 1, false, out);
    expect(out.gear).toBe('R');
    expect(out.gearIndex).toBe(-1);

    // Upshifting across gears 1 -> 5
    computeVehicleGearAndRpm(20, 140, false, false, 1, false, out);
    expect(out.gear).toBe('1');
    computeVehicleGearAndRpm(48, 140, false, false, 1, false, out);
    expect(out.gear).toBe('2');
    computeVehicleGearAndRpm(78, 140, false, false, 1, false, out);
    expect(out.gear).toBe('3');
    computeVehicleGearAndRpm(105, 140, false, false, 1, false, out);
    expect(out.gear).toBe('4');
    computeVehicleGearAndRpm(136, 140, false, false, 1, false, out);
    expect(out.gear).toBe('5');
    expect(out.isRedline).toBe(true);

    // Seated driver arms reach forward (+Z rotation) and driver glances into turn
    const factory = new ThreeModelFactory(makeDummyShadowTex());
    const vRig = factory.createVehicle('taxi', true, 42);
    vRig.driverGroup.visible = true;
    const susp = new VehicleSuspensionController();
    for (let i = 0; i < 6; i++) {
      susp.applyToRig(42, vRig, 140, 0.25 + i * 0.02, 1.0, false, false, 1.0 + i * 0.016, 0.2, 0.016, {
        steerAngle: 0.42,
        handbrakeActive: false,
        tiresPopped: false,
        burnoutSpin: 1,
      });
    }
    expect(vRig.driverArmL!.rotation.z).toBeGreaterThan(0.8);
    expect(vRig.driverArmR!.rotation.z).toBeGreaterThan(0.8);
    expect(vRig.driverGroup.rotation.y).toBeLessThan(-0.08);

    factory.dispose();
  });
});
