import * as THREE from 'three';
import type { CharacterSpriteVariant } from '../assets/palette';
import type { VehicleKind, WeaponId } from '../types';
import { VEHICLE_SPECS } from '../worldData';

export interface VehicleRig {
  group: THREE.Group;
  kind: VehicleKind;
  wheels: THREE.Mesh[];
  chassisMat: THREE.MeshPhysicalMaterial;
  baseColor: THREE.Color;
  headlightCones: THREE.Mesh[];
  lightbarRed?: THREE.Mesh;
  lightbarBlue?: THREE.Mesh;
  sirenRedMat?: THREE.MeshBasicMaterial;
  sirenBlueMat?: THREE.MeshBasicMaterial;
  wakeMesh?: THREE.Mesh;
}

export interface CharacterRig {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  weaponGroup: THREE.Group;
  umbrellaGroup: THREE.Group;
  umbrellaCanopyMat: THREE.MeshStandardMaterial;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  shirtMat: THREE.MeshStandardMaterial;
  pantsMat: THREE.MeshStandardMaterial;
  baseShirtColor: THREE.Color;
}

export interface LighthouseRig {
  group: THREE.Group;
  beamPivot: THREE.Group;
  beamMat: THREE.MeshBasicMaterial;
}

function parseHex(css: string, fallback: number): number {
  if (css.startsWith('#')) {
    const clean = css.slice(1);
    const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
    const n = Number.parseInt(full, 16);
    if (!Number.isNaN(n)) return n;
  }
  return fallback;
}

/** Shared reusable geometries & materials for composite 3D vehicles and characters. */
export class ThreeModelFactory {
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly mats: THREE.Material[] = [];

  private readonly wheelGeo: THREE.CylinderGeometry;
  private readonly rimGeo: THREE.CylinderGeometry;
  private readonly headlightConeGeo: THREE.ConeGeometry;
  private readonly tireMat: THREE.MeshStandardMaterial;
  private readonly rimMat: THREE.MeshStandardMaterial;
  private readonly chromeMat: THREE.MeshStandardMaterial;
  private readonly glassMat: THREE.MeshPhysicalMaterial;
  private readonly headlightMat: THREE.MeshBasicMaterial;
  private readonly taillightMat: THREE.MeshBasicMaterial;
  private readonly headlightBeamMat: THREE.MeshBasicMaterial;
  private readonly contactShadowGeo: THREE.PlaneGeometry;
  private readonly contactShadowMat: THREE.MeshBasicMaterial;

  // Shared character geometries
  private readonly legGeo: THREE.BoxGeometry;
  private readonly armGeo: THREE.BoxGeometry;
  private readonly torsoGeo: THREE.BoxGeometry;
  private readonly headGeo: THREE.SphereGeometry;
  private readonly hairGeo: THREE.BoxGeometry;
  private readonly umbrellaDomeGeo: THREE.ConeGeometry;
  private readonly umbrellaPoleGeo: THREE.CylinderGeometry;
  private readonly ringGeo: THREE.RingGeometry;
  private readonly skinMat: THREE.MeshStandardMaterial;
  private readonly hairMat: THREE.MeshStandardMaterial;
  private readonly weaponMetalMat: THREE.MeshStandardMaterial;

  constructor(contactShadowTex: THREE.CanvasTexture) {
    const g = <T extends THREE.BufferGeometry>(geo: T): T => {
      this.geos.push(geo);
      return geo;
    };
    const m = <T extends THREE.Material>(mat: T): T => {
      this.mats.push(mat);
      return mat;
    };

    this.wheelGeo = g(new THREE.CylinderGeometry(5.6, 5.6, 4.2, 12));
    this.rimGeo = g(new THREE.CylinderGeometry(3.2, 3.2, 4.6, 10));
    this.headlightConeGeo = g(new THREE.ConeGeometry(20, 96, 10, 1, true));
    this.headlightConeGeo.translate(0, -48, 0);
    this.headlightConeGeo.rotateZ(Math.PI / 2);

    this.tireMat = m(new THREE.MeshStandardMaterial({ color: 0x101419, roughness: 0.9, metalness: 0.05 }));
    this.rimMat = m(new THREE.MeshStandardMaterial({ color: 0xd0dce6, roughness: 0.25, metalness: 0.85 }));
    this.chromeMat = m(new THREE.MeshStandardMaterial({ color: 0xdce8f0, roughness: 0.2, metalness: 0.9 }));
    this.glassMat = m(
      new THREE.MeshPhysicalMaterial({
        color: 0x162b3d,
        roughness: 0.12,
        metalness: 0.25,
        clearcoat: 1.0,
        clearcoatRoughness: 0.08,
      })
    );
    this.headlightMat = m(new THREE.MeshBasicMaterial({ color: 0xfff3c4 }));
    this.taillightMat = m(new THREE.MeshBasicMaterial({ color: 0xff2845 }));
    this.headlightBeamMat = m(
      new THREE.MeshBasicMaterial({
        color: 0xfff0b8,
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      })
    );

    this.contactShadowGeo = g(new THREE.PlaneGeometry(1, 1));
    this.contactShadowGeo.rotateX(-Math.PI / 2);
    this.contactShadowMat = m(
      new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      })
    );

    this.legGeo = g(new THREE.BoxGeometry(3.6, 9.5, 3.6));
    this.legGeo.translate(0, -4.75, 0);
    this.armGeo = g(new THREE.BoxGeometry(3.0, 8.2, 3.0));
    this.armGeo.translate(0, -3.5, 0);
    this.torsoGeo = g(new THREE.BoxGeometry(7.2, 9.8, 9.4));
    this.headGeo = g(new THREE.SphereGeometry(3.6, 10, 8));
    this.hairGeo = g(new THREE.BoxGeometry(7.0, 2.5, 7.2));
    this.umbrellaDomeGeo = g(new THREE.ConeGeometry(13.5, 5.5, 8));
    this.umbrellaPoleGeo = g(new THREE.CylinderGeometry(0.45, 0.45, 13, 6));
    this.ringGeo = g(new THREE.RingGeometry(12, 15.5, 20));
    this.ringGeo.rotateX(-Math.PI / 2);

    this.skinMat = m(new THREE.MeshStandardMaterial({ color: 0xc98b5b, roughness: 0.75, metalness: 0.02 }));
    this.hairMat = m(new THREE.MeshStandardMaterial({ color: 0x151317, roughness: 0.88, metalness: 0.04 }));
    this.weaponMetalMat = m(new THREE.MeshStandardMaterial({ color: 0x26313c, roughness: 0.35, metalness: 0.8 }));
  }

  /**
   * Builds a detailed multi-part 3D vehicle aligned along local +X (front) and seated at y = 0.
   */
  public createVehicle(kind: VehicleKind, castShadow: boolean): VehicleRig {
    const spec = VEHICLE_SPECS[kind];
    const len = spec.length;
    const wid = spec.width;
    const group = new THREE.Group();

    const baseColor = new THREE.Color(parseHex(spec.primaryColor, 0x4c707d));
    const accentHex = parseHex(spec.accentColor, 0xff9e3d);

    const chassisMat = new THREE.MeshPhysicalMaterial({
      color: baseColor.clone(),
      roughness: kind === 'rusty_sedan' ? 0.58 : 0.24,
      metalness: kind === 'sports_coupe' ? 0.65 : 0.42,
      clearcoat: kind === 'rusty_sedan' ? 0.25 : 0.92,
      clearcoatRoughness: 0.14,
    });
    this.mats.push(chassisMat);

    const accentMat = new THREE.MeshStandardMaterial({
      color: accentHex,
      roughness: 0.4,
      metalness: 0.35,
    });
    this.mats.push(accentMat);

    // Grounded soft contact shadow
    const shadowDisc = new THREE.Mesh(this.contactShadowGeo, this.contactShadowMat);
    shadowDisc.scale.set(len * 1.28, 1, wid * 1.38);
    shadowDisc.position.y = 0.35;
    group.add(shadowDisc);

    const wheels: THREE.Mesh[] = [];
    const headlightCones: THREE.Mesh[] = [];
    let lightbarRed: THREE.Mesh | undefined;
    let lightbarBlue: THREE.Mesh | undefined;
    let sirenRedMat: THREE.MeshBasicMaterial | undefined;
    let sirenBlueMat: THREE.MeshBasicMaterial | undefined;
    let wakeMesh: THREE.Mesh | undefined;

    const addWheel = (wx: number, wz: number, radiusScale = 1): void => {
      const wheel = new THREE.Mesh(this.wheelGeo, this.tireMat);
      wheel.rotation.x = Math.PI / 2;
      wheel.scale.set(radiusScale, 1, radiusScale);
      wheel.position.set(wx, 5.6 * radiusScale, wz);
      const rim = new THREE.Mesh(this.rimGeo, this.rimMat);
      wheel.add(rim);
      group.add(wheel);
      wheels.push(wheel);
    };

    const addBox = (
      sx: number,
      sy: number,
      sz: number,
      px: number,
      py: number,
      pz: number,
      mat: THREE.Material
    ): THREE.Mesh => {
      const geo = new THREE.BoxGeometry(sx, sy, sz);
      this.geos.push(geo);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(px, py, pz);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      group.add(mesh);
      return mesh;
    };

    if (kind === 'speedboat') {
      // V-hull speedboat with windshield, racing stripe, console & outboard motor
      addBox(len * 0.88, 9, wid * 0.86, -2, 6.5, 0, chassisMat);
      // Tapered bow nose
      const bowGeo = new THREE.ConeGeometry(wid * 0.48, len * 0.32, 4);
      bowGeo.rotateZ(-Math.PI / 2);
      bowGeo.rotateX(Math.PI / 4);
      this.geos.push(bowGeo);
      const bow = new THREE.Mesh(bowGeo, chassisMat);
      bow.scale.set(1, 0.55, 1.08);
      bow.position.set(len * 0.48, 7.2, 0);
      group.add(bow);

      addBox(len * 0.72, 2.2, wid * 0.34, 2, 11.4, 0, accentMat);
      // Tinted curved-look windscreen
      addBox(8, 6.5, wid * 0.72, 6, 13.2, 0, this.glassMat);
      // Cockpit seats & outboard motor
      addBox(12, 4.5, wid * 0.62, -10, 10.2, 0, this.tireMat);
      addBox(7, 10, 6.5, -len * 0.48, 9, 0, this.chromeMat);

      // Trailing water wake plane
      const wakeGeo = new THREE.PlaneGeometry(34, wid * 1.1);
      wakeGeo.rotateX(-Math.PI / 2);
      this.geos.push(wakeGeo);
      const wakeMat = new THREE.MeshBasicMaterial({
        color: 0xaaf2ff,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      });
      this.mats.push(wakeMat);
      wakeMesh = new THREE.Mesh(wakeGeo, wakeMat);
      wakeMesh.position.set(-len * 0.68, 0.6, 0);
      group.add(wakeMesh);
    } else if (kind === 'scooter') {
      // 1987 Vespa/Bajaj coastal scooter
      addWheel(len * 0.34, 0, 0.72);
      addWheel(-len * 0.34, 0, 0.72);
      addBox(len * 0.68, 4.5, wid * 0.52, -2, 6.8, 0, chassisMat);
      addBox(8, 12.5, wid * 0.56, len * 0.24, 12.5, 0, chassisMat);
      addBox(14, 4.2, wid * 0.46, -6, 12.5, 0, this.tireMat);
      addBox(3, 3.2, wid * 0.85, len * 0.24, 18.8, 0, this.chromeMat);
      addBox(2.5, 3.5, 4.2, len * 0.33, 17.5, 0, this.headlightMat);
    } else if (kind === 'auto_rickshaw') {
      // Iconic Indian 3-wheeler black & yellow auto-rickshaw
      addWheel(len * 0.36, 0, 0.82);
      addWheel(-len * 0.3, wid * 0.46, 0.82);
      addWheel(-len * 0.3, -wid * 0.46, 0.82);
      // Lower black & yellow tub
      addBox(len * 0.86, 10.5, wid * 0.92, -1, 10.2, 0, chassisMat);
      addBox(len * 0.88, 3.2, wid * 0.96, -1, 13.8, 0, accentMat);
      // Front cowling + yellow roof canopy
      addBox(8, 12, wid * 0.74, len * 0.32, 16, 0, accentMat);
      addBox(len * 0.76, 4.5, wid * 0.92, -3, 25.5, 0, accentMat);
      // Windshield + canopy posts
      addBox(2.4, 9.5, wid * 0.68, len * 0.26, 20.5, 0, this.glassMat);
      addBox(2, 10, 2, -len * 0.36, 20.2, wid * 0.4, this.chromeMat);
      addBox(2, 10, 2, -len * 0.36, 20.2, -wid * 0.4, this.chromeMat);
      addBox(2.5, 3.5, 4.5, len * 0.44, 11.5, 0, this.headlightMat);
    } else {
      // Four-wheel vehicles (sedan, taxi, sports coupe, police, armoured van, gold truck)
      const wheelX = len * 0.32;
      const wheelZ = wid * 0.47;
      const wheelScale = kind === 'gold_truck' || kind === 'armoured_van' ? 1.15 : 0.95;
      addWheel(wheelX, wheelZ, wheelScale);
      addWheel(wheelX, -wheelZ, wheelScale);
      addWheel(-wheelX, wheelZ, wheelScale);
      addWheel(-wheelX, -wheelZ, wheelScale);

      const isHeavy = kind === 'gold_truck' || kind === 'armoured_van';
      const isSport = kind === 'sports_coupe';
      const bodyH = isHeavy ? 14 : isSport ? 8.2 : 10.4;
      const bodyY = 5.5 + bodyH * 0.5;

      // Primary lower chassis
      addBox(len * 0.94, bodyH, wid * 0.94, 0, bodyY, 0, chassisMat);
      // Chrome front & rear bumpers
      addBox(3.2, 3.6, wid * 0.98, len * 0.48, 6.8, 0, this.chromeMat);
      addBox(3.0, 3.6, wid * 0.98, -len * 0.48, 6.8, 0, this.chromeMat);
      // Side accent racing stripe / police stripe
      addBox(len * 0.88, 2.4, wid * 0.97, 0, bodyY + 0.5, 0, accentMat);

      if (kind === 'gold_truck') {
        // Cab in front + tall armoured bullion container behind
        addBox(len * 0.28, 13, wid * 0.88, len * 0.28, bodyY + 11.5, 0, chassisMat);
        addBox(len * 0.26, 7.5, wid * 0.91, len * 0.3, bodyY + 12.2, 0, this.glassMat);
        addBox(len * 0.62, 22, wid * 0.96, -len * 0.16, bodyY + 15.5, 0, accentMat);
      } else if (kind === 'armoured_van') {
        // Heavy boxy SWAT/armoured body + roof turret hatch
        addBox(len * 0.78, 14, wid * 0.9, -len * 0.06, bodyY + 12, 0, chassisMat);
        addBox(len * 0.22, 6.5, wid * 0.86, len * 0.24, bodyY + 11.5, 0, this.glassMat);
        addBox(12, 3.2, 12, -4, bodyY + 20.5, 0, this.chromeMat);
      } else {
        // Classic 80s sedan / sports coupe greenhouse cabin
        const cabinLen = isSport ? len * 0.46 : len * 0.52;
        const cabinH = isSport ? 6.8 : 9.2;
        const cabinX = isSport ? -len * 0.04 : -len * 0.02;
        addBox(cabinLen, cabinH, wid * 0.8, cabinX, bodyY + bodyH * 0.5 + cabinH * 0.45, 0, chassisMat);
        // Wrap-around dark tinted windows
        addBox(cabinLen * 1.04, cabinH * 0.66, wid * 0.76, cabinX, bodyY + bodyH * 0.5 + cabinH * 0.46, 0, this.glassMat);
        addBox(cabinLen * 0.82, cabinH * 0.66, wid * 0.84, cabinX, bodyY + bodyH * 0.5 + cabinH * 0.46, 0, this.glassMat);

        if (isSport) {
          // 1987 rear GT spoiler & twin hood vents
          addBox(5, 1.8, wid * 0.92, -len * 0.42, bodyY + bodyH * 0.5 + 4.8, 0, accentMat);
          addBox(2.4, 4.5, 2.2, -len * 0.42, bodyY + bodyH * 0.5 + 2.2, wid * 0.34, this.tireMat);
          addBox(2.4, 4.5, 2.2, -len * 0.42, bodyY + bodyH * 0.5 + 2.2, -wid * 0.34, this.tireMat);
        } else if (kind === 'taxi') {
          // Illuminated roof TAXI sign
          const taxiSignMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });
          this.mats.push(taxiSignMat);
          addBox(7.5, 3.8, 13, 0, bodyY + bodyH * 0.5 + cabinH + 1.8, 0, taxiSignMat);
        } else if (kind === 'police_cruiser') {
          // Red & blue roof siren lightbar
          sirenRedMat = new THREE.MeshBasicMaterial({ color: 0xff2e54 });
          sirenBlueMat = new THREE.MeshBasicMaterial({ color: 0x00b8ff });
          this.mats.push(sirenRedMat, sirenBlueMat);
          const barY = bodyY + bodyH * 0.5 + cabinH + 1.8;
          lightbarRed = addBox(4.5, 3.4, 8.5, 2, barY, -4.8, sirenRedMat);
          lightbarBlue = addBox(4.5, 3.4, 8.5, 2, barY, 4.8, sirenBlueMat);
        }
      }

      // Twin headlights + red tail lights
      addBox(2, 3.2, 5.2, len * 0.475, bodyY + 0.5, wid * 0.31, this.headlightMat);
      addBox(2, 3.2, 5.2, len * 0.475, bodyY + 0.5, -wid * 0.31, this.headlightMat);
      addBox(2, 2.8, 5.6, -len * 0.475, bodyY + 0.6, wid * 0.31, this.taillightMat);
      addBox(2, 2.8, 5.6, -len * 0.475, bodyY + 0.6, -wid * 0.31, this.taillightMat);
    }

    // Volumetric road headlight cones
    if (kind !== 'speedboat') {
      const coneOffsets = kind === 'scooter' || kind === 'auto_rickshaw' ? [0] : [wid * 0.28, -wid * 0.28];
      for (const cz of coneOffsets) {
        const cone = new THREE.Mesh(this.headlightConeGeo, this.headlightBeamMat);
        cone.position.set(len * 0.48, 8.5, cz);
        cone.scale.set(1, 0.24, 1);
        group.add(cone);
        headlightCones.push(cone);
      }
    }

    return {
      group,
      kind,
      wheels,
      chassisMat,
      baseColor,
      headlightCones,
      lightbarRed,
      lightbarBlue,
      sirenRedMat,
      sirenBlueMat,
      wakeMesh,
    };
  }

  /**
   * Builds an articulated 3D character grounded at y = 0, facing +X.
   */
  public createCharacter(
    variant: CharacterSpriteVariant,
    isBoss: boolean,
    castShadow: boolean
  ): CharacterRig {
    const group = new THREE.Group();
    const bodyGroup = new THREE.Group();
    group.add(bodyGroup);

    const palette = this.resolveCharacterPalette(variant);
    const shirtMat = new THREE.MeshStandardMaterial({
      color: palette.shirt,
      roughness: 0.72,
      metalness: 0.08,
    });
    const pantsMat = new THREE.MeshStandardMaterial({
      color: palette.pants,
      roughness: 0.82,
      metalness: 0.04,
    });
    const umbrellaCanopyMat = new THREE.MeshStandardMaterial({
      color: 0xff2e88,
      roughness: 0.55,
      metalness: 0.05,
    });
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x00e5ff,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.mats.push(shirtMat, pantsMat, umbrellaCanopyMat, ringMat);

    // Contact shadow disc
    const shadowDisc = new THREE.Mesh(this.contactShadowGeo, this.contactShadowMat);
    shadowDisc.scale.set(22, 1, 22);
    shadowDisc.position.y = 0.3;
    group.add(shadowDisc);

    // Ground role/target indicator ring
    const ringMesh = new THREE.Mesh(this.ringGeo, ringMat);
    ringMesh.position.y = 0.65;
    group.add(ringMesh);

    const scale = isBoss ? 1.24 : 1.0;
    bodyGroup.scale.setScalar(scale);

    // Articulated legs
    const leftLeg = new THREE.Mesh(this.legGeo, pantsMat);
    leftLeg.position.set(0, 9.5, -2.5);
    leftLeg.castShadow = castShadow;
    bodyGroup.add(leftLeg);

    const rightLeg = new THREE.Mesh(this.legGeo, pantsMat);
    rightLeg.position.set(0, 9.5, 2.5);
    rightLeg.castShadow = castShadow;
    bodyGroup.add(rightLeg);

    // Torso / 1987 jacket
    const torso = new THREE.Mesh(this.torsoGeo, shirtMat);
    torso.position.set(0, 14.5, 0);
    torso.castShadow = castShadow;
    bodyGroup.add(torso);

    // Articulated arms
    const leftArm = new THREE.Mesh(this.armGeo, shirtMat);
    leftArm.position.set(0.5, 18.2, -5.8);
    leftArm.castShadow = castShadow;
    bodyGroup.add(leftArm);

    const rightArm = new THREE.Mesh(this.armGeo, shirtMat);
    rightArm.position.set(0.5, 18.2, 5.8);
    rightArm.castShadow = castShadow;
    bodyGroup.add(rightArm);

    // Head + hair
    const head = new THREE.Mesh(this.headGeo, this.skinMat);
    head.position.set(0.3, 22.8, 0);
    head.castShadow = castShadow;
    bodyGroup.add(head);

    const hair = new THREE.Mesh(this.hairGeo, this.hairMat);
    hair.position.set(0, 25.4, 0);
    bodyGroup.add(hair);

    // Held weapon attached to right hand
    const weaponGroup = new THREE.Group();
    weaponGroup.position.set(4.5, 14.6, 5.2);
    const barrelGeo = new THREE.BoxGeometry(8.5, 2.0, 1.8);
    this.geos.push(barrelGeo);
    const barrel = new THREE.Mesh(barrelGeo, this.weaponMetalMat);
    barrel.position.set(3.5, 0, 0);
    weaponGroup.add(barrel);
    bodyGroup.add(weaponGroup);

    // Optional monsoon umbrella
    const umbrellaGroup = new THREE.Group();
    umbrellaGroup.position.set(0, 25, 0);
    const pole = new THREE.Mesh(this.umbrellaPoleGeo, this.chromeMat);
    pole.position.y = 3;
    const dome = new THREE.Mesh(this.umbrellaDomeGeo, umbrellaCanopyMat);
    dome.position.y = 9.5;
    umbrellaGroup.add(pole, dome);
    umbrellaGroup.visible = false;
    bodyGroup.add(umbrellaGroup);

    return {
      group,
      bodyGroup,
      leftLeg,
      rightLeg,
      leftArm,
      rightArm,
      weaponGroup,
      umbrellaGroup,
      umbrellaCanopyMat,
      ringMesh,
      ringMat,
      shirtMat,
      pantsMat,
      baseShirtColor: new THREE.Color(palette.shirt),
    };
  }

  public updateCharacterWeaponVisual(rig: CharacterRig, weapon: WeaponId): void {
    rig.weaponGroup.visible = weapon !== 'fists';
    if (weapon === 'pipe') {
      rig.weaponGroup.scale.set(1.5, 0.9, 0.9);
    } else if (weapon === 'shotgun' || weapon === 'smg') {
      rig.weaponGroup.scale.set(1.35, 1.15, 1.1);
    } else {
      rig.weaponGroup.scale.set(0.85, 0.95, 0.95);
    }
  }

  public resolveCharacterPalette(variant: CharacterSpriteVariant): { shirt: number; pants: number } {
    switch (variant) {
      case 'kai':
        return { shirt: 0x00c8e8, pants: 0x1a2636 }; // Vice cyan shirt & dark trousers
      case 'kai_amber':
        return { shirt: 0xff9e3d, pants: 0x222c3a };
      case 'kai_pink':
        return { shirt: 0xff2e88, pants: 0x18172e };
      case 'kai_stealth':
        return { shirt: 0x2a394a, pants: 0x141c26 };
      case 'police':
        return { shirt: 0xc9b078, pants: 0x2b3e58 };
      case 'boss_rathnavel':
        return { shirt: 0xf7e3a1, pants: 0xf5f0e0 };
      case 'ally':
        return { shirt: 0x10b981, pants: 0x1e2c36 };
      case 'enemy_guard':
        return { shirt: 0xc92a49, pants: 0x1b1e26 };
      case 'enemy_shark':
        return { shirt: 0xb048d6, pants: 0x212938 };
      case 'enemy_zafar':
        return { shirt: 0xd97706, pants: 0x1e2430 };
      case 'civilian_b':
        return { shirt: 0xff9e3d, pants: 0x263242 };
      default:
        return { shirt: 0x4ba3c7, pants: 0x24303e };
    }
  }

  /**
   * Builds the iconic Marina Lighthouse with a real rotating volumetric light beam.
   */
  public createLighthouse(): LighthouseRig {
    const group = new THREE.Group();

    const baseGeo = new THREE.CylinderGeometry(24, 30, 18, 12);
    const towerGeo = new THREE.CylinderGeometry(14, 22, 165, 12);
    const stripeGeo = new THREE.CylinderGeometry(17, 19.6, 44, 12);
    const galleryGeo = new THREE.CylinderGeometry(20, 18, 8, 12);
    const lanternGeo = new THREE.CylinderGeometry(11, 11, 20, 10);
    const capGeo = new THREE.ConeGeometry(15, 16, 10);
    const beamGeo = new THREE.ConeGeometry(92, 620, 14, 1, true);
    beamGeo.translate(0, -310, 0);
    beamGeo.rotateZ(Math.PI / 2);

    this.geos.push(baseGeo, towerGeo, stripeGeo, galleryGeo, lanternGeo, capGeo, beamGeo);

    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x3a4a58, roughness: 0.85, metalness: 0.05 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xedf4f7, roughness: 0.55, metalness: 0.06 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xd9384a, roughness: 0.52, metalness: 0.08 });
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0xfff3b0 });
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xffe999,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.mats.push(stoneMat, whiteMat, redMat, beaconMat, beamMat);

    const base = new THREE.Mesh(baseGeo, stoneMat);
    base.position.y = 9;
    const tower = new THREE.Mesh(towerGeo, whiteMat);
    tower.position.y = 100;
    const stripe = new THREE.Mesh(stripeGeo, redMat);
    stripe.position.y = 108;
    const gallery = new THREE.Mesh(galleryGeo, stoneMat);
    gallery.position.y = 184;
    const lantern = new THREE.Mesh(lanternGeo, beaconMat);
    lantern.position.y = 198;
    const cap = new THREE.Mesh(capGeo, redMat);
    cap.position.y = 216;

    const beamPivot = new THREE.Group();
    beamPivot.position.y = 198;
    const beamMesh = new THREE.Mesh(beamGeo, beamMat);
    beamPivot.add(beamMesh);

    group.add(base, tower, stripe, gallery, lantern, cap, beamPivot);
    return { group, beamPivot, beamMat };
  }

  public dispose(): void {
    for (const geo of this.geos) geo.dispose();
    for (const mat of this.mats) mat.dispose();
  }
}
