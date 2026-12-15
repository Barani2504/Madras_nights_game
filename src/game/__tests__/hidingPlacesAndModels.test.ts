import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { SeededRng } from '../rng';
import type { NpcEntity, PlayerState, VehicleEntity } from '../simTypes';
import {
  createDefaultHidingSpots,
  createHidingEvalScratch,
  evaluatePlayerHiding,
  findHidingSpotAt,
  findNearestHidingSpot,
  resolveSafeHidingSpots,
} from '../systems/hidingPlaces';
import { WantedSystem } from '../systems/wantedSystem';
import { CharacterAnimController } from '../render/characterRig';
import {
  BUNDLED_CHARACTER_VARIANTS,
  extractGlbHumanoidBoneSets,
  ModelManifest,
  ModelRegistry,
} from '../render/modelRegistry';
import { ThreeModelFactory } from '../render/threeModels';

function makePlayer(x: number, y: number, vehicleId: number | null = null): PlayerState {
  return {
    x,
    y,
    prevX: x,
    prevY: y,
    vx: 0,
    vy: 0,
    angle: 0,
    prevAngle: 0,
    hp: 100,
    maxHp: 100,
    armour: 0,
    maxArmour: 100,
    weapon: 'pistol',
    attackCooldown: 0,
    meleeSwingTimer: 0,
    shootAnimTimer: 0,
    hitFlash: 0,
    vehicleId,
    walkCycle: 0,
  };
}

function makePoliceOfficer(x: number, y: number, angle = 0): NpcEntity {
  return {
    id: 501,
    x,
    y,
    prevX: x,
    prevY: y,
    vx: 0,
    vy: 0,
    angle,
    prevAngle: angle,
    hp: 65,
    maxHp: 65,
    role: 'police',
    shirtColor: '#2a4d69',
    hasUmbrella: false,
    umbrellaColor: '#000',
    weapon: 'pistol',
    fireCooldown: 0,
    aiTimer: 0,
    windupTimer: 0,
    hitFlash: 0,
    targetX: x,
    targetY: y,
  };
}

function makeSyntheticSkinnedHumanoid(): THREE.Group {
  const root = new THREE.Group();
  root.scale.setScalar(13.5);
  const hips = new THREE.Bone();
  hips.name = 'hips';
  hips.position.set(0, 0.92, 0);
  const spine = new THREE.Bone();
  spine.name = 'spine';
  spine.position.set(0, 0.2, 0);
  const chest = new THREE.Bone();
  chest.name = 'chest';
  chest.position.set(0, 0.25, 0);
  const head = new THREE.Bone();
  head.name = 'head';
  head.position.set(0, 0.22, 0);
  const armL = new THREE.Bone();
  armL.name = 'arm_l';
  armL.position.set(0.18, 0.14, 0);
  const forearmL = new THREE.Bone();
  forearmL.name = 'forearm_l';
  forearmL.position.set(0.28, 0, 0);
  const armR = new THREE.Bone();
  armR.name = 'arm_r';
  armR.position.set(-0.18, 0.14, 0);
  const forearmR = new THREE.Bone();
  forearmR.name = 'forearm_r';
  forearmR.position.set(-0.28, 0, 0);
  const handR = new THREE.Bone();
  handR.name = 'hand_r';
  handR.position.set(-0.24, 0, 0);
  const thighL = new THREE.Bone();
  thighL.name = 'thigh_l';
  thighL.position.set(0.1, -0.05, 0);
  const shinL = new THREE.Bone();
  shinL.name = 'shin_l';
  shinL.position.set(0, -0.42, 0);
  const thighR = new THREE.Bone();
  thighR.name = 'thigh_r';
  thighR.position.set(-0.1, -0.05, 0);
  const shinR = new THREE.Bone();
  shinR.name = 'shin_r';
  shinR.position.set(0, -0.42, 0);

  hips.add(spine, thighL, thighR);
  spine.add(chest);
  chest.add(head, armL, armR);
  armL.add(forearmL);
  armR.add(forearmR);
  forearmR.add(handR);
  thighL.add(shinL);
  thighR.add(shinR);

  const geo = new THREE.BoxGeometry(0.4, 1.7, 0.3);
  const count = geo.attributes.position.count;
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(count * 4), 4));
  const weights = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) weights[i * 4] = 1;
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
  const mesh = new THREE.SkinnedMesh(geo, new THREE.MeshStandardMaterial({ color: 0xffffff }));
  const skeleton = new THREE.Skeleton([
    hips,
    spine,
    chest,
    head,
    armL,
    forearmL,
    armR,
    forearmR,
    handR,
    thighL,
    shinL,
    thighR,
    shinR,
  ]);
  mesh.add(hips);
  mesh.bind(skeleton);
  root.add(mesh);
  return root;
}

describe('GTA-Style Police Hiding Places System', () => {
  it('provides 16 Madras hiding places spanning all districts with foot & vehicle bays', () => {
    const spots = createDefaultHidingSpots();
    expect(spots.length).toBe(16);
    expect(spots.some((s) => s.allowsVehicle)).toBe(true);
    expect(spots.some((s) => !s.allowsVehicle)).toBe(true);
    expect(spots.some((s) => s.kind === 'bush_grove')).toBe(true);
    expect(spots.some((s) => s.kind === 'under_bridge')).toBe(true);
    expect(spots.some((s) => s.kind === 'crate_yard')).toBe(true);

    const snapped = resolveSafeHidingSpots((x, y) => ({ x: x + 2, y: y - 2 }));
    expect(snapped[0].x).toBe(spots[0].x + 2);
    expect(snapped[0].y).toBe(spots[0].y - 2);
  });

  it('enforces GTA V break-LOS-first rule, vehicle size rules, and interior refuge', () => {
    const spots = createDefaultHidingSpots();
    const bush = spots.find((s) => s.kind === 'bush_grove')!;
    const underpass = spots.find((s) => s.kind === 'under_bridge')!;
    const out = createHidingEvalScratch();

    // 1. Inside bush on foot while unseen -> concealed!
    evaluatePlayerHiding(bush.x, bush.y, false, 0, false, false, false, spots, out);
    expect(out.isHidden).toBe(true);
    expect(out.compromised).toBe(false);
    expect(out.sightMultiplier).toBeCloseTo(0.28, 2);
    expect(out.evadeBonusRate).toBeCloseTo(0.95, 2);
    expect(out.label).toBe(bush.name);

    // 2. Inside bush WHILE police are actively watching -> compromised (must break LOS first!)
    evaluatePlayerHiding(bush.x, bush.y, false, 0, true, false, false, spots, out);
    expect(out.isHidden).toBe(false);
    expect(out.inHideoutZone).toBe(true);
    expect(out.compromised).toBe(true);
    expect(out.sightMultiplier).toBe(1.0);

    // 3. Driving a car into a tight bush -> vehicleTooLarge
    evaluatePlayerHiding(bush.x, bush.y, true, 0, false, false, false, spots, out);
    expect(out.isHidden).toBe(false);
    expect(out.vehicleTooLarge).toBe(true);

    // 4. Driving a car into a bridge underpass while unseen -> concealed!
    evaluatePlayerHiding(underpass.x, underpass.y, true, 10, false, false, false, spots, out);
    expect(out.isHidden).toBe(true);
    expect(out.vehicleTooLarge).toBe(false);

    // 5. Walk-in interior refuge while unseen -> deep concealment
    evaluatePlayerHiding(0, 0, false, 0, false, false, true, spots, out);
    expect(out.isHidden).toBe(true);
    expect(out.sightMultiplier).toBeCloseTo(0.2, 2);
    expect(out.evadeBonusRate).toBeCloseTo(1.1, 2);

    expect(findHidingSpotAt(bush.x, bush.y, spots)?.id).toBe(bush.id);
    const nearestCar = findNearestHidingSpot(bush.x, bush.y, true, spots);
    expect(nearestCar?.spot.allowsVehicle).toBe(true);
  });

  it('WantedSystem conceals Kai in hiding spots, shrinks police vision, and accelerates wanted evasion', () => {
    const spots = createDefaultHidingSpots();
    const bush = spots.find((s) => s.kind === 'bush_grove')!;
    const vehicles: VehicleEntity[] = [];

    // Compare evasion rate exposed vs hidden inside bush
    const wantedExposed = new WantedSystem(new SeededRng(42));
    const wantedHidden = new WantedSystem(new SeededRng(42));
    wantedExposed.setLevel(2);
    wantedHidden.setLevel(2);

    const playerExposed = makePlayer(bush.x + 260, bush.y);
    const playerHidden = makePlayer(bush.x, bush.y);
    // Cop 170 wu away looking toward player — visible if exposed (sight ~285 wu), invisible if hidden (285 * 0.28 = 80 wu)!
    const copForExposed = makePoliceOfficer(playerExposed.x - 170, playerExposed.y, 0);
    const copForHidden = makePoliceOfficer(playerHidden.x - 170, playerHidden.y, 0);

    const onEnteredHideout = vi.fn();
    const baseHooks = {
      lockedHeat: false,
      hidingSpots: spots,
      hasLineOfSight: () => true,
      onSirenChirp: () => {},
      onHeatCleared: () => {},
      onPlayerBusted: () => {},
      onSpawnPoliceCruiser: () => {},
      onSpawnPoliceOfficer: () => {},
    };

    for (let i = 0; i < 40; i++) {
      wantedExposed.update(0.1, playerExposed, vehicles, [copForExposed], baseHooks);
      wantedHidden.update(0.1, playerHidden, vehicles, [copForHidden], {
        ...baseHooks,
        onEnteredHideout,
      });
    }

    // Exposed player is spotted in pursuit; hidden player is concealed in 'evading' phase and cooling down!
    expect(wantedExposed.phase).toBe('pursuit');
    expect(wantedExposed.playerHidden).toBe(false);

    expect(wantedHidden.playerHidden).toBe(true);
    expect(playerHidden.isHidden).toBe(true);
    expect(wantedHidden.phase).toBe('evading');
    expect(wantedHidden.activeHideoutName).toBe(bush.name);
    expect(onEnteredHideout).toHaveBeenCalledWith(bush.name);
    expect(wantedHidden.cooldown).toBeLessThan(wantedExposed.cooldown - 4.0);
  });
});

describe('Bundled 3D Character GLBs & SkinnedMesh Bone Animation', () => {
  it('ships valid binary glTF 2.0 character GLBs matching manifest SHA-256 checksums plus 4 NPC variants', () => {
    const manifestPath = resolve(process.cwd(), 'public/models/manifest.json');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf-8')) as ModelManifest;

    const canonicalChars = ['char_kai', 'char_madras_citizen', 'char_tn_police'] as const;
    for (const id of canonicalChars) {
      const entry = manifest.assets[id];
      expect(entry.available).toBe(true);
      const diskPath = resolve(process.cwd(), 'public', entry.url.replace(/^\//, ''));
      expect(existsSync(diskPath)).toBe(true);
      const buf = readFileSync(diskPath);
      expect(buf.subarray(0, 4).toString('utf8')).toBe('glTF');
      const digest = createHash('sha256').update(buf).digest('hex');
      expect(digest).toBe(entry.sha256);

      if (entry.lod1Url) {
        const p1 = resolve(process.cwd(), 'public', entry.lod1Url.replace(/^\//, ''));
        expect(readFileSync(p1).subarray(0, 4).toString('utf8')).toBe('glTF');
      }
      if (entry.lod2Url) {
        const p2 = resolve(process.cwd(), 'public', entry.lod2Url.replace(/^\//, ''));
        expect(readFileSync(p2).subarray(0, 4).toString('utf8')).toBe('glTF');
      }
    }

    for (const variant of BUNDLED_CHARACTER_VARIANTS) {
      const p0 = resolve(process.cwd(), 'public', variant.url.replace(/^\//, ''));
      const p1 = resolve(process.cwd(), 'public', variant.lod1Url.replace(/^\//, ''));
      expect(existsSync(p0)).toBe(true);
      expect(existsSync(p1)).toBe(true);
      expect(readFileSync(p0).subarray(0, 4).toString('utf8')).toBe('glTF');
    }
  });

  it('extracts humanoid bones on GLB replacement and animates idle A-pose, walking, aiming, and stealth crouch', () => {
    const registry = new ModelRegistry();
    const factory = new ThreeModelFactory(new THREE.Texture() as unknown as THREE.CanvasTexture);
    registry.registerLoadedAsset('char_kai', makeSyntheticSkinnedHumanoid(), {
      lod1: makeSyntheticSkinnedHumanoid(),
      category: 'character',
    });

    const rig = registry.resolveSync('char_kai', () => factory.createCharacter('kai', false, false, 1));
    expect(rig.isGlbReplaced).toBe(true);
    expect(rig.glbBoneSets?.length).toBe(2); // LOD0 + LOD1 both extracted!
    expect(rig.weaponGroup.parent?.name).toBe('hand_r');
    expect(rig.weaponGroup.scale.x).toBeCloseTo(1 / 13.5, 3);

    const bones = rig.glbBoneSets![0];
    expect(extractGlbHumanoidBoneSets(rig.glbRoot!).length).toBe(2);

    const anim = new CharacterAnimController();
    // 1. Idle drops T-pose arms down into natural A-pose
    for (let i = 0; i < 15; i++) {
      anim.applyToRig(rig, {
        speed: 0,
        walkCycle: 0,
        worldTime: i * 0.05,
        entityId: -1,
        isDodging: false,
        meleeSwingTimer: 0,
        shootAnimTimer: 0,
        hitFlash: 0,
        isPanicking: false,
        isCallingPolice: false,
        hasUmbrella: false,
        weaponId: 'pistol',
        dt: 0.05,
      });
    }
    expect(bones.armL!.rotation.z).toBeLessThan(-1.0);
    expect(bones.armR!.rotation.z).toBeGreaterThan(1.0);

    // 2. Aiming lifts right arm forward to aim gun
    for (let i = 0; i < 15; i++) {
      anim.applyToRig(rig, {
        speed: 0,
        walkCycle: 0,
        worldTime: 1 + i * 0.05,
        entityId: -1,
        isDodging: false,
        meleeSwingTimer: 0,
        shootAnimTimer: 0.15,
        hitFlash: 0,
        isPanicking: false,
        isCallingPolice: false,
        hasUmbrella: false,
        isAiming: true,
        weaponId: 'pistol',
        dt: 0.05,
      });
    }
    expect(bones.armR!.rotation.x).toBeLessThan(-1.0);

    // 3. Stealth hiding drops hips lower and bends knees into crouch_hide
    const standingHipsY = bones.hipsRestY;
    for (let i = 0; i < 20; i++) {
      const st = anim.applyToRig(rig, {
        speed: 0,
        walkCycle: 0,
        worldTime: 2 + i * 0.05,
        entityId: -1,
        isDodging: false,
        meleeSwingTimer: 0,
        shootAnimTimer: 0,
        hitFlash: 0,
        isPanicking: false,
        isCallingPolice: false,
        hasUmbrella: false,
        isHidden: true,
        weaponId: 'pistol',
        dt: 0.05,
      });
      if (i === 19) expect(st.state).toBe('crouch_hide');
    }
    expect(bones.hips!.position.y).toBeLessThan(standingHipsY - 0.18);
    expect(bones.shinL!.rotation.x).toBeGreaterThan(0.7);

    // 4. Natural human walk & run (no zombie shuffle or scarecrow arms!)
    const walkAnim = new CharacterAnimController();
    let minThigh = Infinity;
    let maxThigh = -Infinity;
    let minArm = Infinity;
    let maxArm = -Infinity;
    for (let i = 0; i < 120; i++) {
      walkAnim.applyToRig(rig, {
        speed: 64,
        walkCycle: i * 0.12,
        worldTime: i * 0.016,
        entityId: 42,
        isDodging: false,
        meleeSwingTimer: 0,
        shootAnimTimer: 0,
        hitFlash: 0,
        isPanicking: false,
        isCallingPolice: false,
        hasUmbrella: false,
        weaponId: 'fists',
        dt: 0.016,
      });
      if (i > 35) {
        minThigh = Math.min(minThigh, bones.thighL!.rotation.x);
        maxThigh = Math.max(maxThigh, bones.thighL!.rotation.x);
        minArm = Math.min(minArm, bones.armL!.rotation.x);
        maxArm = Math.max(maxArm, bones.armL!.rotation.x);
      }
    }
    // Natural human walk swings thigh BOTH forward (< -0.35) AND backward (> +0.18), with relaxed flush arms!
    expect(minThigh).toBeLessThan(-0.35);
    expect(maxThigh).toBeGreaterThan(0.18);
    expect(minArm).toBeLessThan(-0.2);
    expect(maxArm).toBeGreaterThan(0.2);
    expect(Math.abs(bones.armL!.rotation.z)).toBeGreaterThan(1.35);
    expect(Math.abs(bones.armR!.rotation.z)).toBeGreaterThan(1.35);

    registry.dispose();
    factory.dispose();
  });

  it('ships all 16 canonical GLBs with valid glTF headers, matching SHA-256 checksums, and node contracts', () => {
    const manifestPath = resolve(process.cwd(), 'public/models/manifest.json');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf-8')) as ModelManifest;
    const entries = Object.values(manifest.assets);
    expect(entries.length).toBe(16);

    for (const entry of entries) {
      expect(entry.available).toBe(true);
      for (const relUrl of [entry.url, entry.lod1Url, entry.lod2Url]) {
        expect(relUrl).toBeTruthy();
        const diskPath = resolve(process.cwd(), 'public', relUrl!.replace(/^\//, ''));
        expect(existsSync(diskPath)).toBe(true);
        const buf = readFileSync(diskPath);
        expect(buf.subarray(0, 4).toString('utf8')).toBe('glTF');
        if (relUrl === entry.url) {
          const digest = createHash('sha256').update(buf).digest('hex');
          expect(digest).toBe(entry.sha256);
        }
      }
    }
  });

  it('binds exact functional wheels on multi-LOD vehicles without duplicating LOD1/LOD2 wheels and keeps speedboats wheel-less', () => {
    const registry = new ModelRegistry();
    const factory = new ThreeModelFactory(new THREE.Texture() as unknown as THREE.CanvasTexture);

    const makeMockCarLod = (wheelNames: string[]): THREE.Group => {
      const g = new THREE.Group();
      g.scale.setScalar(13.5);
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(1.6, 0.8, 4.2),
        new THREE.MeshStandardMaterial({ name: 'body_paint', color: 0xdddddd })
      );
      body.name = 'body_chassis';
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.1), new THREE.MeshStandardMaterial());
      hl.name = 'headlight_L';
      const bl = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.1), new THREE.MeshStandardMaterial());
      bl.name = 'brakelight_L';
      g.add(body, hl, bl);
      for (const wn of wheelNames) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.2, 8), new THREE.MeshStandardMaterial());
        w.name = wn;
        w.position.set(wn.includes('L') ? 0.75 : -0.75, 0.32, wn.includes('F') ? 1.3 : -1.3);
        g.add(w);
      }
      return g;
    };

    // Register 3-LOD 4-wheel car -> MUST bind exactly 4 functional wheels (NOT 12!)
    registry.registerLoadedAsset('vehicle_ambassador', makeMockCarLod(['wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR']), {
      lod1: makeMockCarLod(['wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR']),
      lod2: makeMockCarLod(['wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR']),
      category: 'vehicle',
    });

    const carRig = registry.resolveSync('vehicle_ambassador', () =>
      factory.createVehicle('rusty_sedan', true, 7)
    );
    expect(carRig.isGlbReplaced).toBe(true);
    expect(carRig.wheels.length).toBe(4);
    expect(carRig.frontWheelPivots.length).toBe(2);
    expect(carRig.wheels.every((w) => typeof w.userData.wheelRadius === 'number' && w.userData.wheelRadius > 2)).toBe(true);

    // Register 3-LOD speedboat (0 wheels!) -> MUST bind 0 wheels cleanly
    registry.registerLoadedAsset('vehicle_speedboat', makeMockCarLod([]), {
      lod1: makeMockCarLod([]),
      category: 'vehicle',
    });
    const boatRig = registry.resolveSync('vehicle_speedboat', () =>
      factory.createVehicle('speedboat', true, 8)
    );
    expect(boatRig.isGlbReplaced).toBe(true);
    expect(boatRig.wheels.length).toBe(0);
    expect(boatRig.frontWheelPivots.length).toBe(0);

    // Register static non-functional landmark dome
    const dome = new THREE.Group();
    const cupola = new THREE.Mesh(new THREE.SphereGeometry(2, 8, 6), new THREE.MeshStandardMaterial());
    cupola.name = 'dome_cupola';
    dome.add(cupola);
    registry.registerLoadedAsset('landmark_indo_saracenic_dome', dome, { category: 'landmark' });
    const placedDome = registry.instantiateStaticLandmark('landmark_indo_saracenic_dome');
    expect(placedDome).not.toBeNull();
    expect(placedDome!.userData.isStaticLandmark).toBe(true);

    registry.dispose();
    factory.dispose();
  });
});

