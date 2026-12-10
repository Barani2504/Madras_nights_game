import * as THREE from 'three';
import type { CharacterSpriteVariant } from '../assets/palette';
import type { VehicleKind, WeaponId } from '../types';
import { VEHICLE_SPECS } from '../worldData';

export interface VehicleRig {
  group: THREE.Group;
  bodyPivot: THREE.Group;
  kind: VehicleKind;
  wheels: THREE.Mesh[];
  frontWheelPivots: THREE.Group[];
  chassisMat: THREE.MeshPhysicalMaterial;
  brakeLightMat: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  headlightCones: THREE.Mesh[];
  lightbarRed?: THREE.Mesh;
  lightbarBlue?: THREE.Mesh;
  sirenRedMat?: THREE.MeshStandardMaterial;
  sirenBlueMat?: THREE.MeshStandardMaterial;
  wakeMesh?: THREE.Mesh;
  // Kinematic suspension state (zero per-frame allocations)
  prevSpeed: number;
  prevAngle: number;
  suspPitch: number;
  suspRoll: number;
  steerAngle: number;
}

export interface CharacterRig {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  torsoGroup: THREE.Group;
  headGroup: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  weaponGroup: THREE.Group;
  weaponMeshes: {
    pipe: THREE.Object3D;
    pistol: THREE.Object3D;
    smg: THREE.Object3D;
    shotgun: THREE.Object3D;
    throwable: THREE.Object3D;
  };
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

export interface PalmInstancedGeometries {
  trunkGeo: THREE.BufferGeometry;
  crownGeo: THREE.BufferGeometry;
  coconutGeo: THREE.BufferGeometry;
}

export interface StreetlampGeometries {
  poleGeo: THREE.BufferGeometry;
  armGeo: THREE.BufferGeometry;
  housingGeo: THREE.BufferGeometry;
  lensGeo: THREE.BufferGeometry;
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

/**
 * Merges a small array of non-indexed or indexed BufferGeometries (positions + normals) into one
 * so InstancedMesh can render rich organic palm crowns or lamp fixtures in a single draw call.
 */
function mergeSimpleGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  let totalVerts = 0;
  for (const g of nonIndexed) {
    totalVerts += g.attributes.position.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  let offset = 0;

  for (const g of nonIndexed) {
    if (!g.attributes.normal) g.computeVertexNormals();
    const pos = g.attributes.position;
    const norm = g.attributes.normal;
    for (let i = 0; i < pos.count; i++) {
      const idx = (offset + i) * 3;
      positions[idx] = pos.getX(i);
      positions[idx + 1] = pos.getY(i);
      positions[idx + 2] = pos.getZ(i);
      normals[idx] = norm.getX(i);
      normals[idx + 1] = norm.getY(i);
      normals[idx + 2] = norm.getZ(i);
    }
    offset += pos.count;
    if (g !== geos[nonIndexed.indexOf(g)]) {
      g.dispose();
    }
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  return merged;
}

/**
 * Builds realistic curved coastal coconut palm tree geometries (curved trunk + 10 arching pinnate fronds + coconuts).
 */
export function createCurvedPalmGeometries(): PalmInstancedGeometries {
  // Gently curved slender tropical palm trunk
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(2.8, 18, 1.2),
    new THREE.Vector3(6.5, 40, 2.4),
    new THREE.Vector3(9.0, 62, 3.0),
  ]);
  const trunkGeo = new THREE.TubeGeometry(curve, 12, 3.0, 8, false);
  // Taper trunk realistically from sturdy base (~4.6) to slender crown neck (~2.1)
  const tPos = trunkGeo.attributes.position;
  for (let i = 0; i < tPos.count; i++) {
    const y = tPos.getY(i);
    const t = Math.max(0, Math.min(1, y / 62));
    const center = curve.getPoint(t);
    const scale = 1.48 - t * 0.78 + Math.sin(t * 28) * 0.06; // subtle bark growth rings
    tPos.setXYZ(
      i,
      center.x + (tPos.getX(i) - center.x) * scale,
      y,
      center.z + (tPos.getZ(i) - center.z) * scale
    );
  }
  trunkGeo.computeVertexNormals();

  // Build 10 arching tapered palm fronds radiating in two natural tiers from crown top (9, 62, 3)
  const frondGeos: THREE.BufferGeometry[] = [];
  const crownX = 9.0;
  const crownY = 62.0;
  const crownZ = 3.0;

  const makeFrond = (yaw: number, length: number, lift: number, droop: number, width: number) => {
    const segs = 6;
    const verts: number[] = [];
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const sideX = -sinY;
    const sideZ = cosY;

    const pt = (s: number, lateral: number): [number, number, number] => {
      const dist = s * length;
      const archY = Math.sin(s * Math.PI * 0.72) * lift - s * s * droop;
      const wScale = Math.sin(Math.pow(s, 0.7) * Math.PI) * width;
      const vDrop = Math.abs(lateral) * 2.2; // natural V-fold along palm leaflet spine
      return [
        crownX + cosY * dist + sideX * lateral * wScale,
        crownY + archY - vDrop,
        crownZ + sinY * dist + sideZ * lateral * wScale,
      ];
    };

    for (let i = 0; i < segs; i++) {
      const s0 = i / segs;
      const s1 = (i + 1) / segs;
      // Left leaflet strip
      const c0 = pt(s0, 0);
      const l0 = pt(s0, -1);
      const c1 = pt(s1, 0);
      const l1 = pt(s1, -1);
      verts.push(...c0, ...l0, ...c1, ...l0, ...l1, ...c1);
      // Right leaflet strip
      const r0 = pt(s0, 1);
      const r1 = pt(s1, 1);
      verts.push(...c0, ...c1, ...r0, ...r0, ...c1, ...r1);
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    g.computeVertexNormals();
    return g;
  };

  // Lower drooping canopy tier (6 long fronds)
  for (let i = 0; i < 6; i++) {
    const yaw = (i / 6) * Math.PI * 2 + 0.15;
    frondGeos.push(makeFrond(yaw, 34, 10, 18, 5.2));
  }
  // Upper reaching canopy tier (5 shorter upright fronds)
  for (let i = 0; i < 5; i++) {
    const yaw = (i / 5) * Math.PI * 2 + 0.55;
    frondGeos.push(makeFrond(yaw, 25, 16, 8, 4.4));
  }

  const crownGeo = mergeSimpleGeometries(frondGeos);
  for (const g of frondGeos) g.dispose();

  // Clustered coconuts right below the crown
  const cocoParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const c = new THREE.SphereGeometry(2.1, 6, 5);
    c.translate(crownX + Math.cos(a) * 3.1, crownY - 2.6, crownZ + Math.sin(a) * 3.1);
    cocoParts.push(c);
  }
  const coconutGeo = mergeSimpleGeometries(cocoParts);
  for (const g of cocoParts) g.dispose();

  return { trunkGeo, crownGeo, coconutGeo };
}

/**
 * Builds realistic galvanized cobra-head highway streetlamp geometries (pole + curved mast arm + fixture + glowing lens).
 */
export function createCobraStreetlampGeometries(): StreetlampGeometries {
  const poleGeo = new THREE.CylinderGeometry(1.0, 1.75, 52, 8);
  poleGeo.translate(0, 26, 0);

  const armCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 48, 0),
    new THREE.Vector3(4, 54.5, 0),
    new THREE.Vector3(12, 56, 0),
    new THREE.Vector3(17, 55.2, 0),
  ]);
  const armGeo = new THREE.TubeGeometry(armCurve, 8, 0.72, 6, false);

  const housingGeo = new THREE.BoxGeometry(7.2, 2.2, 3.6);
  housingGeo.translate(18.5, 55.0, 0);

  const lensGeo = new THREE.BoxGeometry(5.4, 0.9, 2.8);
  lensGeo.translate(18.5, 53.7, 0);

  return { poleGeo, armGeo, housingGeo, lensGeo };
}

/**
 * Builds a beveled extruded automotive profile along local +X (front) centered in Z (width).
 */
function buildExtrudedProfile(
  pts: Array<[number, number]>,
  width: number,
  bevelSize = 1.2
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }
  shape.closePath();

  const innerDepth = Math.max(2, width - bevelSize * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerDepth,
    bevelEnabled: bevelSize > 0,
    bevelThickness: bevelSize,
    bevelSize: bevelSize * 0.75,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -innerDepth / 2);
  geo.computeVertexNormals();
  return geo;
}

/** Shared reusable geometries & materials for realistic composite 3D vehicles and articulated characters. */
export class ThreeModelFactory {
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly mats: THREE.Material[] = [];

  private readonly wheelGeo: THREE.CylinderGeometry;
  private readonly rimOuterGeo: THREE.CylinderGeometry;
  private readonly rimHubGeo: THREE.CylinderGeometry;
  private readonly headlightConeGeo: THREE.ConeGeometry;
  private readonly tireMat: THREE.MeshStandardMaterial;
  private readonly rimMat: THREE.MeshStandardMaterial;
  private readonly chromeMat: THREE.MeshStandardMaterial;
  private readonly darkTrimMat: THREE.MeshStandardMaterial;
  private readonly exhaustMat: THREE.MeshStandardMaterial;
  private readonly glassMat: THREE.MeshPhysicalMaterial;
  private readonly interiorMat: THREE.MeshStandardMaterial;
  private readonly headlightMat: THREE.MeshStandardMaterial;
  private readonly headlightBeamMat: THREE.MeshBasicMaterial;
  private readonly licensePlateMat: THREE.MeshStandardMaterial;
  private readonly teakMat: THREE.MeshStandardMaterial;
  private readonly contactShadowGeo: THREE.PlaneGeometry;
  private readonly contactShadowMat: THREE.MeshBasicMaterial;

  // Shared realistic organic character geometries
  private readonly thighGeo: THREE.CapsuleGeometry;
  private readonly shoeGeo: THREE.BoxGeometry;
  private readonly upperArmGeo: THREE.CapsuleGeometry;
  private readonly forearmGeo: THREE.CapsuleGeometry;
  private readonly torsoGeo: THREE.CylinderGeometry;
  private readonly pelvisGeo: THREE.CylinderGeometry;
  private readonly beltGeo: THREE.CylinderGeometry;
  private readonly collarGeo: THREE.CylinderGeometry;
  private readonly neckGeo: THREE.CylinderGeometry;
  private readonly headGeo: THREE.SphereGeometry;
  private readonly hairCapGeo: THREE.SphereGeometry;
  private readonly shadesGeo: THREE.BoxGeometry;
  private readonly umbrellaDomeGeo: THREE.ConeGeometry;
  private readonly umbrellaPoleGeo: THREE.CylinderGeometry;
  private readonly ringGeo: THREE.RingGeometry;
  private readonly skinMat: THREE.MeshStandardMaterial;
  private readonly hairMat: THREE.MeshStandardMaterial;
  private readonly shoeMat: THREE.MeshStandardMaterial;
  private readonly leatherMat: THREE.MeshStandardMaterial;
  private readonly weaponMetalMat: THREE.MeshStandardMaterial;
  private readonly woodStockMat: THREE.MeshStandardMaterial;
  private readonly flameTipMat: THREE.MeshStandardMaterial;

  constructor(contactShadowTex: THREE.CanvasTexture) {
    const g = <T extends THREE.BufferGeometry>(geo: T): T => {
      this.geos.push(geo);
      return geo;
    };
    const m = <T extends THREE.Material>(mat: T): T => {
      this.mats.push(mat);
      return mat;
    };

    // High-segment automotive tires & alloy rims
    this.wheelGeo = g(new THREE.CylinderGeometry(5.8, 5.8, 4.4, 18));
    this.rimOuterGeo = g(new THREE.CylinderGeometry(3.7, 3.7, 4.7, 14));
    this.rimHubGeo = g(new THREE.CylinderGeometry(1.5, 1.5, 5.0, 8));

    this.headlightConeGeo = g(new THREE.ConeGeometry(22, 115, 14, 1, true));
    this.headlightConeGeo.translate(0, -57.5, 0);
    this.headlightConeGeo.rotateZ(Math.PI / 2);

    this.tireMat = m(
      new THREE.MeshStandardMaterial({ color: 0x13161a, roughness: 0.92, metalness: 0.04 })
    );
    this.rimMat = m(
      new THREE.MeshStandardMaterial({ color: 0xd8e0e6, roughness: 0.2, metalness: 0.9 })
    );
    this.chromeMat = m(
      new THREE.MeshStandardMaterial({ color: 0xe6edf2, roughness: 0.14, metalness: 0.96 })
    );
    this.darkTrimMat = m(
      new THREE.MeshStandardMaterial({ color: 0x1a2026, roughness: 0.72, metalness: 0.22 })
    );
    this.exhaustMat = m(
      new THREE.MeshStandardMaterial({ color: 0x8e99a3, roughness: 0.28, metalness: 0.88 })
    );
    this.interiorMat = m(
      new THREE.MeshStandardMaterial({ color: 0x11151a, roughness: 0.9, metalness: 0.05 })
    );
    this.glassMat = m(
      new THREE.MeshPhysicalMaterial({
        color: 0x0e1c28,
        roughness: 0.07,
        metalness: 0.12,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        reflectivity: 0.95,
        envMapIntensity: 1.8,
      })
    );
    this.headlightMat = m(
      new THREE.MeshStandardMaterial({
        color: 0xfff8e0,
        emissive: 0xfff0c4,
        emissiveIntensity: 2.2,
        roughness: 0.15,
        metalness: 0.1,
      })
    );
    this.headlightBeamMat = m(
      new THREE.MeshBasicMaterial({
        color: 0xfff0c2,
        transparent: true,
        opacity: 0.12,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      })
    );
    this.licensePlateMat = m(
      new THREE.MeshStandardMaterial({ color: 0xe8e4d5, roughness: 0.45, metalness: 0.2 })
    );
    this.teakMat = m(
      new THREE.MeshStandardMaterial({ color: 0x7a4c28, roughness: 0.42, metalness: 0.08 })
    );

    this.contactShadowGeo = g(new THREE.PlaneGeometry(1, 1));
    this.contactShadowGeo.rotateX(-Math.PI / 2);
    this.contactShadowMat = m(
      new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      })
    );

    // Organic sculpted character sub-geometries
    this.thighGeo = g(new THREE.CapsuleGeometry(1.75, 6.4, 5, 8));
    this.thighGeo.translate(0, -4.6, 0);
    this.shoeGeo = g(new THREE.BoxGeometry(4.4, 2.0, 2.6));
    this.shoeGeo.translate(0.9, -8.8, 0);

    this.upperArmGeo = g(new THREE.CapsuleGeometry(1.32, 3.6, 4, 8));
    this.upperArmGeo.translate(0, -2.6, 0);
    this.forearmGeo = g(new THREE.CapsuleGeometry(1.12, 3.4, 4, 8));
    this.forearmGeo.translate(0, -6.2, 0);

    this.torsoGeo = g(new THREE.CylinderGeometry(4.3, 3.5, 9.2, 10));
    this.pelvisGeo = g(new THREE.CylinderGeometry(3.6, 3.4, 2.6, 10));
    this.beltGeo = g(new THREE.CylinderGeometry(3.75, 3.75, 1.1, 10));
    this.collarGeo = g(new THREE.CylinderGeometry(2.6, 3.4, 1.4, 10));
    this.neckGeo = g(new THREE.CylinderGeometry(1.35, 1.55, 2.4, 8));
    this.headGeo = g(new THREE.SphereGeometry(3.25, 12, 10));
    this.hairCapGeo = g(new THREE.SphereGeometry(3.45, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.56));
    this.shadesGeo = g(new THREE.BoxGeometry(1.2, 1.15, 4.6));

    this.umbrellaDomeGeo = g(new THREE.ConeGeometry(13.5, 5.2, 10));
    this.umbrellaPoleGeo = g(new THREE.CylinderGeometry(0.4, 0.4, 13, 6));
    this.ringGeo = g(new THREE.RingGeometry(12.2, 14.8, 24));
    this.ringGeo.rotateX(-Math.PI / 2);

    this.skinMat = m(
      new THREE.MeshStandardMaterial({ color: 0xc18154, roughness: 0.68, metalness: 0.02 })
    );
    this.hairMat = m(
      new THREE.MeshStandardMaterial({ color: 0x161314, roughness: 0.82, metalness: 0.06 })
    );
    this.shoeMat = m(
      new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.65, metalness: 0.12 })
    );
    this.leatherMat = m(
      new THREE.MeshStandardMaterial({ color: 0x2a1c15, roughness: 0.55, metalness: 0.1 })
    );
    this.weaponMetalMat = m(
      new THREE.MeshStandardMaterial({ color: 0x2b343e, roughness: 0.28, metalness: 0.88 })
    );
    this.woodStockMat = m(
      new THREE.MeshStandardMaterial({ color: 0x5c361e, roughness: 0.62, metalness: 0.05 })
    );
    this.flameTipMat = m(
      new THREE.MeshStandardMaterial({
        color: 0xff9e3d,
        emissive: 0xff621a,
        emissiveIntensity: 2.2,
        roughness: 0.4,
      })
    );
  }

  /**
   * Builds a realistic sculpted composite 3D vehicle aligned along local +X (front) and seated at y = 0.
   * Features beveled ExtrudeGeometry body profiles, steerable front wheels, suspension pivot, and glowing lights.
   */
  public createVehicle(kind: VehicleKind, castShadow: boolean): VehicleRig {
    const spec = VEHICLE_SPECS[kind];
    const len = spec.length;
    const wid = spec.width;
    const halfL = len * 0.5;
    const halfW = wid * 0.5;

    const group = new THREE.Group();
    const bodyPivot = new THREE.Group();
    group.add(bodyPivot);

    const baseColor = new THREE.Color(parseHex(spec.primaryColor, 0x4c707d));
    const accentHex = parseHex(spec.accentColor, 0xff9e3d);

    // Automotive clearcoat metallic paint finish
    const chassisMat = new THREE.MeshPhysicalMaterial({
      color: baseColor.clone(),
      roughness: kind === 'rusty_sedan' ? 0.54 : kind === 'armoured_van' ? 0.45 : 0.2,
      metalness: kind === 'sports_coupe' ? 0.72 : kind === 'rusty_sedan' ? 0.32 : 0.52,
      clearcoat: kind === 'rusty_sedan' ? 0.22 : kind === 'armoured_van' ? 0.3 : 1.0,
      clearcoatRoughness: kind === 'rusty_sedan' ? 0.42 : 0.1,
      envMapIntensity: 1.55,
    });
    this.mats.push(chassisMat);

    const accentMat = new THREE.MeshPhysicalMaterial({
      color: accentHex,
      roughness: 0.3,
      metalness: 0.45,
      clearcoat: 0.75,
      clearcoatRoughness: 0.16,
    });
    this.mats.push(accentMat);

    const brakeLightMat = new THREE.MeshStandardMaterial({
      color: 0xb81426,
      emissive: 0xff1e38,
      emissiveIntensity: 0.9,
      roughness: 0.18,
      metalness: 0.1,
    });
    this.mats.push(brakeLightMat);

    // Grounded soft contact shadow under axles
    const shadowDisc = new THREE.Mesh(this.contactShadowGeo, this.contactShadowMat);
    shadowDisc.scale.set(len * 1.32, 1, wid * 1.44);
    shadowDisc.position.y = 0.28;
    group.add(shadowDisc);

    const wheels: THREE.Mesh[] = [];
    const frontWheelPivots: THREE.Group[] = [];
    const headlightCones: THREE.Mesh[] = [];
    let lightbarRed: THREE.Mesh | undefined;
    let lightbarBlue: THREE.Mesh | undefined;
    let sirenRedMat: THREE.MeshStandardMaterial | undefined;
    let sirenBlueMat: THREE.MeshStandardMaterial | undefined;
    let wakeMesh: THREE.Mesh | undefined;

    const addWheel = (wx: number, wz: number, radiusScale = 1, isFront = false): void => {
      const steerPivot = new THREE.Group();
      steerPivot.position.set(wx, 5.8 * radiusScale, wz);
      group.add(steerPivot);
      if (isFront) frontWheelPivots.push(steerPivot);

      const wheel = new THREE.Mesh(this.wheelGeo, this.tireMat);
      wheel.rotation.x = Math.PI / 2;
      wheel.scale.set(radiusScale, 1, radiusScale);
      wheel.castShadow = castShadow;

      const rim = new THREE.Mesh(this.rimOuterGeo, this.rimMat);
      const hub = new THREE.Mesh(this.rimHubGeo, this.darkTrimMat);
      wheel.add(rim, hub);
      steerPivot.add(wheel);
      wheels.push(wheel);
    };

    const addBodyPart = (
      geo: THREE.BufferGeometry,
      px: number,
      py: number,
      pz: number,
      mat: THREE.Material,
      rotX = 0,
      rotY = 0,
      rotZ = 0
    ): THREE.Mesh => {
      this.geos.push(geo);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(px, py, pz);
      mesh.rotation.set(rotX, rotY, rotZ);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      bodyPivot.add(mesh);
      return mesh;
    };

    const addBox = (
      sx: number,
      sy: number,
      sz: number,
      px: number,
      py: number,
      pz: number,
      mat: THREE.Material,
      rotZ = 0
    ): THREE.Mesh => addBodyPart(new THREE.BoxGeometry(sx, sy, sz), px, py, pz, mat, 0, 0, rotZ);

    if (kind === 'speedboat') {
      // Sculpted V-hull coastal speedboat with teak deck, curved marine glass & outboard engine
      const hullGeo = buildExtrudedProfile(
        [
          [-halfL * 0.94, 3.0],
          [halfL * 0.65, 3.0],
          [halfL * 1.04, 10.6],
          [halfL * 0.55, 11.4],
          [-halfL * 0.96, 10.8],
        ],
        wid * 0.88,
        1.1
      );
      addBodyPart(hullGeo, 0, 0, 0, chassisMat);
      // Varnished teakwood foredeck inlay
      addBox(len * 0.44, 1.4, wid * 0.66, halfL * 0.34, 11.4, 0, this.teakMat);
      // Racing trim stripe
      addBox(len * 0.82, 2.0, wid * 0.91, -1, 8.6, 0, accentMat);
      // Recessed dark cockpit tub + leather bucket seats
      addBox(len * 0.44, 4.2, wid * 0.68, -halfL * 0.26, 10.2, 0, this.interiorMat);
      addBox(7.5, 5.5, 7.5, -halfL * 0.16, 12.2, -wid * 0.18, this.leatherMat);
      addBox(7.5, 5.5, 7.5, -halfL * 0.16, 12.2, wid * 0.18, this.leatherMat);
      // Raked marine windshield
      addBox(10, 6.2, wid * 0.74, halfL * 0.08, 13.8, 0, this.glassMat, -0.35);
      // Stainless bow grab rails
      addBox(len * 0.36, 0.9, 0.9, halfL * 0.4, 12.6, wid * 0.35, this.chromeMat);
      addBox(len * 0.36, 0.9, 0.9, halfL * 0.4, 12.6, -wid * 0.35, this.chromeMat);
      // Sculpted outboard motor cowling
      addBox(8.5, 11.5, 7.2, -halfL * 0.98, 10.8, 0, this.darkTrimMat);
      addBox(6.5, 3.0, 7.5, -halfL * 0.98, 15.2, 0, accentMat);

      // Frothy dual-trail water wake
      const wakeGeo = new THREE.PlaneGeometry(46, wid * 1.25);
      wakeGeo.rotateX(-Math.PI / 2);
      this.geos.push(wakeGeo);
      const wakeMat = new THREE.MeshBasicMaterial({
        color: 0xd4f4ff,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      });
      this.mats.push(wakeMat);
      wakeMesh = new THREE.Mesh(wakeGeo, wakeMat);
      wakeMesh.position.set(-halfL * 1.48, 0.6, 0);
      group.add(wakeMesh);
    } else if (kind === 'scooter') {
      // Realistic 1987 coastal Italian/Indian scooter (Vespa/Bajaj Chetak style)
      addWheel(len * 0.34, 0, 0.7, true);
      addWheel(-len * 0.34, 0, 0.7, false);
      const frameGeo = buildExtrudedProfile(
        [
          [-halfL * 0.85, 6.5],
          [halfL * 0.42, 5.2],
          [halfL * 0.62, 18.2],
          [halfL * 0.32, 18.4],
          [halfL * 0.14, 8.2],
          [-halfL * 0.25, 11.8],
          [-halfL * 0.9, 11.5],
        ],
        wid * 0.52,
        0.9
      );
      addBodyPart(frameGeo, 0, 0, 0, chassisMat);
      // Curved side engine cowls
      addBox(len * 0.38, 6.2, wid * 0.76, -halfL * 0.44, 9.2, 0, chassisMat);
      // Stepped leather saddle
      addBox(len * 0.42, 3.6, wid * 0.56, -halfL * 0.28, 13.4, 0, this.leatherMat);
      // Chrome handlebars + round headlamp nacelle + tail lamp
      addBox(2.6, 2.2, wid * 0.96, halfL * 0.44, 19.2, 0, this.chromeMat);
      addBodyPart(new THREE.CylinderGeometry(2.3, 2.3, 2.4, 10), halfL * 0.54, 18.4, 0, this.headlightMat, 0, 0, Math.PI / 2);
      addBox(2.0, 2.6, 3.4, -halfL * 0.9, 11.2, 0, brakeLightMat);
      addBox(8.5, 1.4, 1.4, -halfL * 0.56, 5.5, wid * 0.34, this.exhaustMat);
    } else if (kind === 'auto_rickshaw') {
      // Iconic black & yellow Indian 3-wheeler auto-rickshaw
      addWheel(len * 0.38, 0, 0.78, true);
      addWheel(-len * 0.3, halfW * 0.9, 0.78, false);
      addWheel(-len * 0.3, -halfW * 0.9, 0.78, false);

      // Sculpted lower black steel tub + curved front nose fairing
      const tubGeo = buildExtrudedProfile(
        [
          [-halfL * 0.9, 5.8],
          [halfL * 0.78, 5.8],
          [halfL * 0.96, 13.8],
          [halfL * 0.54, 21.8],
          [halfL * 0.34, 21.8],
          [halfL * 0.25, 14.5],
          [-halfL * 0.9, 14.5],
        ],
        wid * 0.9,
        0.9
      );
      addBodyPart(tubGeo, 0, 0, 0, chassisMat);
      // Iconic bright yellow mid-body belt & arched vinyl canopy roof
      addBox(len * 0.92, 3.4, wid * 0.95, -0.5, 13.2, 0, accentMat);
      const roofGeo = buildExtrudedProfile(
        [
          [-halfL * 0.88, 24.4],
          [halfL * 0.48, 24.4],
          [halfL * 0.36, 27.6],
          [-halfL * 0.78, 27.8],
        ],
        wid * 0.92,
        0.8
      );
      addBodyPart(roofGeo, 0, 0, 0, accentMat);
      // Sloped windshield + tubular canopy stanchions + passenger bench
      addBox(2.0, 8.2, wid * 0.68, halfL * 0.48, 20.6, 0, this.glassMat, -0.22);
      addBox(1.5, 10.5, 1.5, -halfL * 0.8, 19.6, halfW * 0.8, this.chromeMat);
      addBox(1.5, 10.5, 1.5, -halfL * 0.8, 19.6, -halfW * 0.8, this.chromeMat);
      addBox(8.5, 5.0, wid * 0.78, -halfL * 0.46, 13.2, 0, this.leatherMat);
      // Center headlamp + twin rear brake lights + rear spare wheel
      addBodyPart(new THREE.CylinderGeometry(2.6, 2.6, 2.2, 10), halfL * 0.94, 11.4, 0, this.headlightMat, 0, 0, Math.PI / 2);
      addBox(1.8, 2.8, 3.6, -halfL * 0.9, 10.8, halfW * 0.65, brakeLightMat);
      addBox(1.8, 2.8, 3.6, -halfL * 0.9, 10.8, -halfW * 0.65, brakeLightMat);
      addBodyPart(new THREE.CylinderGeometry(4.2, 4.2, 2.6, 12), -halfL * 0.94, 11.2, 0, this.tireMat, 0, 0, Math.PI / 2);
    } else {
      // Four-wheel sculpted vehicles (sports_coupe, sedan, rusty_sedan, taxi, police_cruiser, armoured_van, gold_truck)
      const isHeavy = kind === 'gold_truck' || kind === 'armoured_van';
      const isSport = kind === 'sports_coupe';
      const wheelX = len * 0.31;
      const wheelZ = halfW * 0.92;
      const wheelScale = isHeavy ? 1.14 : isSport ? 0.96 : 0.94;

      addWheel(wheelX, wheelZ, wheelScale, true);
      addWheel(wheelX, -wheelZ, wheelScale, true);
      addWheel(-wheelX, wheelZ, wheelScale, false);
      addWheel(-wheelX, -wheelZ, wheelScale, false);

      if (kind === 'gold_truck') {
        // Heavy commercial bullion truck: sloped armored cab + ribbed cargo vault
        const cabGeo = buildExtrudedProfile(
          [
            [halfL * 0.14, 6.2],
            [halfL * 0.95, 6.2],
            [halfL * 0.98, 17.5],
            [halfL * 0.78, 27.5],
            [halfL * 0.16, 28.0],
          ],
          wid * 0.88,
          1.0
        );
        addBodyPart(cabGeo, 0, 0, 0, chassisMat);
        // Wide windshield + side cab windows
        addBox(3.0, 8.2, wid * 0.78, halfL * 0.84, 21.8, 0, this.glassMat, -0.22);
        addBox(len * 0.22, 7.6, wid * 0.92, halfL * 0.5, 21.8, 0, this.glassMat);
        // Heavy armored bullion vault box with structural ribs
        addBox(len * 0.64, 26.5, wid * 0.98, -halfL * 0.31, 20.5, 0, accentMat);
        addBox(len * 0.66, 3.0, wid * 1.01, -halfL * 0.31, 32.8, 0, this.chromeMat);
        addBox(len * 0.66, 3.0, wid * 1.01, -halfL * 0.31, 8.8, 0, this.darkTrimMat);
        // Vertical chrome exhaust stacks
        addBodyPart(new THREE.CylinderGeometry(1.1, 1.1, 22, 8), halfL * 0.12, 22, halfW * 0.94, this.exhaustMat);
        addBodyPart(new THREE.CylinderGeometry(1.1, 1.1, 22, 8), halfL * 0.12, 22, -halfW * 0.94, this.exhaustMat);
        // Heavy front grille & bumpers
        addBox(2.5, 7.2, wid * 0.62, halfL * 0.97, 12.2, 0, this.darkTrimMat);
        addBox(3.4, 4.2, wid * 1.02, halfL * 0.99, 7.5, 0, this.chromeMat);
        addBox(3.2, 4.2, wid * 1.02, -halfL * 0.97, 7.5, 0, this.chromeMat);
      } else if (kind === 'armoured_van') {
        // Tactical SWAT / bank armored van with beveled nose, slit windshields & roof turret hatch
        const vanGeo = buildExtrudedProfile(
          [
            [-halfL * 0.96, 6.4],
            [halfL * 0.94, 6.4],
            [halfL * 0.96, 15.8],
            [halfL * 0.62, 17.5],
            [halfL * 0.42, 27.6],
            [-halfL * 0.94, 27.6],
          ],
          wid * 0.94,
          1.1
        );
        addBodyPart(vanGeo, 0, 0, 0, chassisMat);
        // Armored recessed windshield + side armor trim
        addBox(2.8, 6.8, wid * 0.78, halfL * 0.54, 22.2, 0, this.glassMat, -0.34);
        addBox(len * 0.88, 2.8, wid * 0.98, 0, 14.5, 0, this.darkTrimMat);
        // Heavy push bullbar + roof hatch
        addBox(4.0, 8.0, wid * 0.7, halfL * 0.98, 11.2, 0, this.darkTrimMat);
        addBodyPart(new THREE.CylinderGeometry(6.2, 6.6, 3.2, 10), -4, 29.2, 0, this.darkTrimMat);
      } else if (isSport) {
        // Sleek 1987 low-slung GT Sports Coupe (Ferrari Testarossa / Countach coastal wedge!)
        const coupeGeo = buildExtrudedProfile(
          [
            [-halfL * 0.96, 5.2],
            [halfL * 0.94, 4.8],
            [halfL * 0.98, 10.6],
            [halfL * 0.46, 13.0],
            [halfL * 0.08, 19.6],
            [-halfL * 0.48, 19.4],
            [-halfL * 0.94, 14.4],
          ],
          wid * 0.94,
          1.25
        );
        addBodyPart(coupeGeo, 0, 0, 0, chassisMat);
        // Raked front windshield & fastback rear glass
        addBox(len * 0.24, 1.4, wid * 0.78, halfL * 0.28, 16.5, 0, this.glassMat, -0.48);
        addBox(len * 0.26, 1.4, wid * 0.76, -halfL * 0.66, 16.8, 0, this.glassMat, 0.36);
        // Side glass windows
        addBox(len * 0.38, 5.2, wid * 0.86, -halfL * 0.16, 16.2, 0, this.glassMat);
        // Side intake strakes (signature 1987 exotic styling)
        addBox(len * 0.32, 3.8, wid * 0.98, -halfL * 0.18, 9.6, 0, this.darkTrimMat);
        // Sculpted GT rear spoiler wing + twin stanchions
        addBox(6.2, 1.5, wid * 0.96, -halfL * 0.86, 19.2, 0, chassisMat, 0.08);
        addBox(3.4, 4.8, 1.6, -halfL * 0.84, 16.4, halfW * 0.66, this.darkTrimMat);
        addBox(3.4, 4.8, 1.6, -halfL * 0.84, 16.4, -halfW * 0.66, this.darkTrimMat);
        // Front chin splitter + rear diffuser + quad chrome exhaust pipes
        addBox(3.6, 2.0, wid * 0.98, halfL * 0.94, 5.6, 0, this.darkTrimMat);
        addBox(3.0, 2.8, wid * 0.92, -halfL * 0.95, 6.2, 0, this.darkTrimMat);
        for (const ez of [-halfW * 0.46, -halfW * 0.26, halfW * 0.26, halfW * 0.46]) {
          addBodyPart(new THREE.CylinderGeometry(0.95, 0.95, 3.6, 8), -halfL * 0.98, 6.0, ez, this.exhaustMat, 0, 0, Math.PI / 2);
        }
        // Aerodynamic side wing mirrors
        addBox(2.4, 1.8, 3.2, halfL * 0.24, 14.0, halfW * 0.98, chassisMat);
        addBox(2.4, 1.8, 3.2, halfL * 0.24, 14.0, -halfW * 0.98, chassisMat);
      } else {
        // Authentic 1987 Hindustan Ambassador / Premier Padmini Coastal Sedan silhouette
        const sedanGeo = buildExtrudedProfile(
          [
            [-halfL * 0.96, 5.6],
            [halfL * 0.96, 5.6],
            [halfL * 0.98, 13.6],
            [halfL * 0.72, 15.2], // classic rounded Ambassador bonnet arch
            [halfL * 0.42, 15.0],
            [halfL * 0.14, 23.0],
            [-halfL * 0.46, 23.0],
            [-halfL * 0.74, 15.4],
            [-halfL * 0.97, 14.4],
          ],
          wid * 0.94,
          1.25
        );
        addBodyPart(sedanGeo, 0, 0, 0, chassisMat);

        // Interior cabin silhouette (dashboard, bucket seats & steering wheel visible under glass)
        addBox(len * 0.14, 4.2, wid * 0.72, halfL * 0.18, 15.8, 0, this.interiorMat);
        addBox(5.2, 6.2, wid * 0.3, -halfL * 0.08, 17.0, -halfW * 0.32, this.interiorMat);
        addBox(5.2, 6.2, wid * 0.3, -halfL * 0.08, 17.0, halfW * 0.32, this.interiorMat);
        addBodyPart(
          new THREE.TorusGeometry(2.1, 0.38, 6, 12),
          halfL * 0.12,
          17.6,
          halfW * 0.32, // Right-hand drive (India!)
          this.darkTrimMat,
          0,
          Math.PI / 2,
          0
        );

        // Raked windshield, rear glass & side cabin greenhouse windows
        addBox(len * 0.2, 1.5, wid * 0.8, halfL * 0.3, 19.0, 0, this.glassMat, -0.68);
        addBox(len * 0.19, 1.5, wid * 0.8, -halfL * 0.59, 19.2, 0, this.glassMat, 0.65);
        addBox(len * 0.46, 6.2, wid * 0.86, -halfL * 0.15, 19.0, 0, this.glassMat);

        // Chrome front grille, chrome bumper overriders & side body molding
        addBox(2.2, 4.6, wid * 0.54, halfL * 0.97, 10.6, 0, this.darkTrimMat);
        addBox(2.7, 1.1, wid * 0.58, halfL * 0.98, 11.6, 0, this.chromeMat);
        addBox(2.7, 0.9, wid * 0.56, halfL * 0.98, 9.8, 0, this.chromeMat);
        addBox(3.4, 3.2, wid * 1.0, halfL * 0.98, 7.2, 0, this.chromeMat);
        addBox(3.2, 3.2, wid * 1.0, -halfL * 0.98, 7.2, 0, this.chromeMat);
        // Classic Ambassador vertical chrome bumper overriders
        addBox(1.8, 4.6, 1.6, halfL * 1.01, 7.8, halfW * 0.45, this.chromeMat);
        addBox(1.8, 4.6, 1.6, halfL * 1.01, 7.8, -halfW * 0.45, this.chromeMat);
        addBox(len * 0.9, 1.6, wid * 0.97, 0, 11.4, 0, accentMat);

        // Round chrome Ambassador headlamp bezels
        addBodyPart(
          new THREE.TorusGeometry(2.3, 0.48, 6, 12),
          halfL * 0.98,
          11.4,
          halfW * 0.64,
          this.chromeMat,
          0,
          Math.PI / 2,
          0
        );
        addBodyPart(
          new THREE.TorusGeometry(2.3, 0.48, 6, 12),
          halfL * 0.98,
          11.4,
          -halfW * 0.64,
          this.chromeMat,
          0,
          Math.PI / 2,
          0
        );

        // Side mirrors & chrome exhaust pipe
        addBox(2.2, 2.0, 2.8, halfL * 0.26, 15.4, halfW * 0.98, this.darkTrimMat);
        addBox(2.2, 2.0, 2.8, halfL * 0.26, 15.4, -halfW * 0.98, this.darkTrimMat);
        addBodyPart(new THREE.CylinderGeometry(0.95, 0.95, 4.2, 8), -halfL * 0.98, 6.0, -halfW * 0.52, this.exhaustMat, 0, 0, Math.PI / 2);

        if (kind === 'taxi') {
          // Iconic 1987 Madras black-and-yellow Ambassador taxi roof cap & illuminated TAXI crown
          addBox(len * 0.56, 1.4, wid * 0.88, -halfL * 0.16, 23.2, 0, accentMat);
          const taxiSignMat = new THREE.MeshStandardMaterial({
            color: 0xffd866,
            emissive: 0xffb833,
            emissiveIntensity: 1.5,
            roughness: 0.25,
          });
          this.mats.push(taxiSignMat);
          addBox(6.8, 3.4, 12.2, -halfL * 0.12, 25.4, 0, taxiSignMat);
        } else if (kind === 'police_cruiser') {
          // Heavy front police bullbar + translucent dual-dome roof siren lightbar + whip radio antenna
          addBox(3.5, 6.8, wid * 0.52, halfL * 1.02, 10.6, 0, this.darkTrimMat);
          addBodyPart(
            new THREE.CylinderGeometry(0.22, 0.35, 22, 6),
            -halfL * 0.78,
            24,
            halfW * 0.74,
            this.chromeMat
          );
          sirenRedMat = new THREE.MeshStandardMaterial({
            color: 0xff2644,
            emissive: 0xff1e3c,
            emissiveIntensity: 2.4,
            roughness: 0.15,
          });
          sirenBlueMat = new THREE.MeshStandardMaterial({
            color: 0x1ea8ff,
            emissive: 0x00a2ff,
            emissiveIntensity: 2.4,
            roughness: 0.15,
          });
          this.mats.push(sirenRedMat, sirenBlueMat);
          const barY = 24.8;
          addBox(4.8, 2.0, 4.2, -halfL * 0.1, barY, 0, this.chromeMat);
          lightbarRed = addBox(4.6, 3.2, 7.6, -halfL * 0.1, barY + 0.4, -5.4, sirenRedMat);
          lightbarBlue = addBox(4.6, 3.2, 7.6, -halfL * 0.1, barY + 0.4, 5.4, sirenBlueMat);
        }
      }

      // Twin glowing headlights + dynamic red tail/brake lights + amber corner indicators + license plate
      const headY = isSport ? 9.4 : isHeavy ? 11.4 : 11.2;
      const tailY = isSport ? 11.2 : isHeavy ? 11.4 : 11.8;
      addBox(2.2, 2.8, 5.2, halfL * 0.96, headY, halfW * 0.64, this.headlightMat);
      addBox(2.2, 2.8, 5.2, halfL * 0.96, headY, -halfW * 0.64, this.headlightMat);
      addBox(2.2, 2.6, 6.0, -halfL * 0.96, tailY, halfW * 0.62, brakeLightMat);
      addBox(2.2, 2.6, 6.0, -halfL * 0.96, tailY, -halfW * 0.62, brakeLightMat);
      addBox(1.2, 2.6, 6.6, -halfL * 0.97, tailY - 2.2, 0, this.licensePlateMat);
    }

    // Volumetric road headlight beams attached to bodyPivot so they pitch with suspension!
    if (kind !== 'speedboat') {
      const coneOffsets =
        kind === 'scooter' || kind === 'auto_rickshaw' ? [0] : [halfW * 0.56, -halfW * 0.56];
      for (const cz of coneOffsets) {
        const cone = new THREE.Mesh(this.headlightConeGeo, this.headlightBeamMat);
        cone.position.set(halfL * 0.94, 9.2, cz);
        cone.scale.set(1, 0.2, 1);
        bodyPivot.add(cone);
        headlightCones.push(cone);
      }
    }

    return {
      group,
      bodyPivot,
      kind,
      wheels,
      frontWheelPivots,
      chassisMat,
      brakeLightMat,
      baseColor,
      headlightCones,
      lightbarRed,
      lightbarBlue,
      sirenRedMat,
      sirenBlueMat,
      wakeMesh,
      prevSpeed: 0,
      prevAngle: 0,
      suspPitch: 0,
      suspRoll: 0,
      steerAngle: 0,
    };
  }

  /**
   * Builds a realistic organic articulated 3D human figure grounded at y = 0, facing +X.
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
      roughness: 0.78,
      metalness: 0.04,
    });
    const pantsMat = new THREE.MeshStandardMaterial({
      color: palette.pants,
      roughness: 0.86,
      metalness: 0.03,
    });
    const umbrellaCanopyMat = new THREE.MeshStandardMaterial({
      color: 0x243447,
      roughness: 0.45,
      metalness: 0.08,
    });
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x00e5ff,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.mats.push(shirtMat, pantsMat, umbrellaCanopyMat, ringMat);

    // Soft grounded contact shadow
    const shadowDisc = new THREE.Mesh(this.contactShadowGeo, this.contactShadowMat);
    shadowDisc.scale.set(21, 1, 21);
    shadowDisc.position.y = 0.25;
    group.add(shadowDisc);

    // Subtle ground indicator ring (only shown on key enemies/bosses/VIPs)
    const ringMesh = new THREE.Mesh(this.ringGeo, ringMat);
    ringMesh.position.y = 0.55;
    group.add(ringMesh);

    const scale = isBoss ? 1.2 : 1.0;
    bodyGroup.scale.setScalar(scale);

    // Articulated organic legs + shoes
    const makeLeg = (zOffset: number): THREE.Group => {
      const legGroup = new THREE.Group();
      legGroup.position.set(0, 9.8, zOffset);
      const limb = new THREE.Mesh(this.thighGeo, pantsMat);
      limb.castShadow = castShadow;
      const shoe = new THREE.Mesh(this.shoeGeo, this.shoeMat);
      shoe.castShadow = castShadow;
      legGroup.add(limb, shoe);
      return legGroup;
    };
    const leftLeg = makeLeg(-2.15);
    const rightLeg = makeLeg(2.15);
    bodyGroup.add(leftLeg, rightLeg);

    // Articulated upper torso group (enables breathing, stride twist, and forward sprint lean)
    const torsoGroup = new THREE.Group();
    torsoGroup.position.set(0, 10.2, 0);
    bodyGroup.add(torsoGroup);

    const pelvis = new THREE.Mesh(this.pelvisGeo, pantsMat);
    pelvis.position.y = 0.6;
    const belt = new THREE.Mesh(this.beltGeo, this.leatherMat);
    belt.position.y = 1.6;
    const torso = new THREE.Mesh(this.torsoGeo, shirtMat);
    torso.position.y = 6.2;
    torso.scale.set(0.84, 1, 1.12); // broader shoulders along Z, slimmer chest front-to-back
    torso.castShadow = castShadow;
    const collar = new THREE.Mesh(this.collarGeo, shirtMat);
    collar.position.y = 10.9;
    torsoGroup.add(pelvis, belt, torso, collar);

    // Articulated arms (sleeved upper arm + bare forearm)
    const makeArm = (zOffset: number): THREE.Group => {
      const armGroup = new THREE.Group();
      armGroup.position.set(0.2, 9.6, zOffset);
      const upper = new THREE.Mesh(this.upperArmGeo, shirtMat);
      upper.castShadow = castShadow;
      const fore = new THREE.Mesh(this.forearmGeo, this.skinMat);
      fore.castShadow = castShadow;
      armGroup.add(upper, fore);
      return armGroup;
    };
    const leftArm = makeArm(-5.1);
    const rightArm = makeArm(5.1);
    torsoGroup.add(leftArm, rightArm);

    // Head group with neck, realistic sculpted skull, hair cap, and optional 1987 aviator shades
    const headGroup = new THREE.Group();
    headGroup.position.set(0.2, 11.4, 0);
    torsoGroup.add(headGroup);

    const neck = new THREE.Mesh(this.neckGeo, this.skinMat);
    neck.position.y = 0.9;
    const head = new THREE.Mesh(this.headGeo, this.skinMat);
    head.position.y = 3.6;
    head.scale.set(1.0, 1.12, 0.92);
    head.castShadow = castShadow;
    // Subtle sculpted nose ridge so silhouettes read naturally in close third-person camera
    const noseGeo = new THREE.BoxGeometry(1.1, 1.4, 0.9);
    this.geos.push(noseGeo);
    const nose = new THREE.Mesh(noseGeo, this.skinMat);
    nose.position.set(3.2, 3.5, 0);
    const hair = new THREE.Mesh(this.hairCapGeo, this.hairMat);
    hair.position.set(-0.2, 4.1, 0);
    hair.scale.set(1.04, 1.08, 0.96);
    headGroup.add(neck, head, nose, hair);

    if (variant.startsWith('kai') || isBoss) {
      const shades = new THREE.Mesh(this.shadesGeo, this.glassMat);
      shades.position.set(2.9, 3.8, 0);
      headGroup.add(shades);
    }

    // Period 1987 Madras character accents: Tamil Nadu Police peaked cap, draped saree pallu, or boss tie
    if (variant === 'police') {
      const capCrownGeo = new THREE.CylinderGeometry(3.4, 3.1, 1.9, 10);
      const capVisorGeo = new THREE.BoxGeometry(2.6, 0.5, 4.4);
      this.geos.push(capCrownGeo, capVisorGeo);
      const capCrown = new THREE.Mesh(capCrownGeo, shirtMat);
      capCrown.position.set(0, 6.6, 0);
      const capVisor = new THREE.Mesh(capVisorGeo, this.leatherMat);
      capVisor.position.set(2.6, 5.7, 0);
      capVisor.rotation.z = -0.18;
      headGroup.add(capCrown, capVisor);
    } else if (variant === 'civilian_b') {
      // Draped Madras cotton saree pallu diagonally across shoulder
      const palluGeo = new THREE.BoxGeometry(7.2, 1.2, 2.2);
      this.geos.push(palluGeo);
      const palluMat = new THREE.MeshStandardMaterial({
        color: 0xd4a03e,
        roughness: 0.72,
        metalness: 0.06,
      });
      this.mats.push(palluMat);
      const pallu = new THREE.Mesh(palluGeo, palluMat);
      pallu.position.set(0.2, 6.8, -0.4);
      pallu.rotation.set(0.55, 0.2, 0.65);
      torsoGroup.add(pallu);
    } else if (variant === 'boss_rathnavel') {
      const tieGeo = new THREE.BoxGeometry(0.8, 6.2, 1.2);
      this.geos.push(tieGeo);
      const tieMat = new THREE.MeshStandardMaterial({ color: 0x8c1c2c, roughness: 0.45, metalness: 0.12 });
      this.mats.push(tieMat);
      const tie = new THREE.Mesh(tieGeo, tieMat);
      tie.position.set(3.6, 6.4, 0);
      torsoGroup.add(tie);
    }

    // Detailed weapon visuals mounted in right hand
    const weaponGroup = new THREE.Group();
    weaponGroup.position.set(4.2, 5.2, 4.8);
    torsoGroup.add(weaponGroup);

    const makeWeaponMesh = (parts: Array<{ geo: THREE.BufferGeometry; mat: THREE.Material; pos: [number, number, number] }>) => {
      const wg = new THREE.Group();
      for (const p of parts) {
        this.geos.push(p.geo);
        const mesh = new THREE.Mesh(p.geo, p.mat);
        mesh.position.set(p.pos[0], p.pos[1], p.pos[2]);
        wg.add(mesh);
      }
      wg.visible = false;
      weaponGroup.add(wg);
      return wg;
    };

    const pipeMesh = makeWeaponMesh([
      { geo: new THREE.CylinderGeometry(0.65, 0.65, 13.5, 8).rotateZ(Math.PI / 2), mat: this.chromeMat, pos: [4.8, 0, 0] },
    ]);
    const pistolMesh = makeWeaponMesh([
      { geo: new THREE.BoxGeometry(6.5, 1.6, 1.3), mat: this.weaponMetalMat, pos: [2.6, 0.5, 0] },
      { geo: new THREE.BoxGeometry(1.8, 3.2, 1.2), mat: this.darkTrimMat, pos: [0.4, -1.0, 0] },
    ]);
    const smgMesh = makeWeaponMesh([
      { geo: new THREE.BoxGeometry(9.6, 2.2, 1.6), mat: this.weaponMetalMat, pos: [3.6, 0.4, 0] },
      { geo: new THREE.BoxGeometry(1.4, 4.5, 1.1), mat: this.darkTrimMat, pos: [4.6, -2.0, 0] },
      { geo: new THREE.BoxGeometry(1.6, 3.0, 1.2), mat: this.darkTrimMat, pos: [0.4, -1.2, 0] },
    ]);
    const shotgunMesh = makeWeaponMesh([
      { geo: new THREE.CylinderGeometry(0.65, 0.65, 12.5, 8).rotateZ(Math.PI / 2), mat: this.weaponMetalMat, pos: [5.4, 0.6, 0] },
      { geo: new THREE.BoxGeometry(4.6, 1.8, 1.7), mat: this.woodStockMat, pos: [4.8, -0.3, 0] },
      { geo: new THREE.BoxGeometry(4.5, 2.2, 1.5), mat: this.woodStockMat, pos: [-1.4, -0.2, 0] },
    ]);
    const throwableMesh = makeWeaponMesh([
      { geo: new THREE.CylinderGeometry(1.1, 1.3, 3.8, 8), mat: this.glassMat, pos: [1.5, 0, 0] },
      { geo: new THREE.SphereGeometry(0.9, 6, 6), mat: this.flameTipMat, pos: [1.5, 2.4, 0] },
    ]);

    // Optional realistic monsoon umbrella
    const umbrellaGroup = new THREE.Group();
    umbrellaGroup.position.set(0, 15, 0);
    const pole = new THREE.Mesh(this.umbrellaPoleGeo, this.chromeMat);
    pole.position.y = 3;
    const dome = new THREE.Mesh(this.umbrellaDomeGeo, umbrellaCanopyMat);
    dome.position.y = 9.2;
    umbrellaGroup.add(pole, dome);
    umbrellaGroup.visible = false;
    torsoGroup.add(umbrellaGroup);

    return {
      group,
      bodyGroup,
      torsoGroup,
      headGroup,
      leftLeg,
      rightLeg,
      leftArm,
      rightArm,
      weaponGroup,
      weaponMeshes: {
        pipe: pipeMesh,
        pistol: pistolMesh,
        smg: smgMesh,
        shotgun: shotgunMesh,
        throwable: throwableMesh,
      },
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
    rig.weaponMeshes.pipe.visible = weapon === 'pipe';
    rig.weaponMeshes.pistol.visible = weapon === 'pistol';
    rig.weaponMeshes.smg.visible = weapon === 'smg';
    rig.weaponMeshes.shotgun.visible = weapon === 'shotgun';
    rig.weaponMeshes.throwable.visible = weapon === 'molotov' || weapon === 'grenade';
  }

  public resolveCharacterPalette(variant: CharacterSpriteVariant): { shirt: number; pants: number } {
    switch (variant) {
      case 'kai':
        return { shirt: 0x1e8ca6, pants: 0x1c2530 }; // Grounded coastal teal linen shirt & charcoal slacks
      case 'kai_amber':
        return { shirt: 0xc9732e, pants: 0x242b33 };
      case 'kai_pink':
        return { shirt: 0xb8336a, pants: 0x1d1d2b };
      case 'kai_stealth':
        return { shirt: 0x26313d, pants: 0x141a21 };
      case 'police':
        return { shirt: 0xb89f6d, pants: 0x2d3b4d }; // Realistic khaki Tamil Nadu police uniform
      case 'boss_rathnavel':
        return { shirt: 0xebe3cf, pants: 0xe3dbc8 }; // Crisp ivory coastal linen suit
      case 'ally':
        return { shirt: 0x287a60, pants: 0x222c33 };
      case 'enemy_guard':
        return { shirt: 0x8f2938, pants: 0x1c1f24 };
      case 'enemy_shark':
        return { shirt: 0x6b3a7d, pants: 0x212730 };
      case 'enemy_zafar':
        return { shirt: 0xa66328, pants: 0x22262e };
      case 'civilian_b':
        return { shirt: 0xb87a46, pants: 0x2d3845 };
      default:
        return { shirt: 0x4f788f, pants: 0x27313d };
    }
  }

  /**
   * Builds the realistic Marina Lighthouse with masonry tower, balcony gallery, Fresnel glass lantern & rotating beam.
   */
  public createLighthouse(): LighthouseRig {
    const group = new THREE.Group();

    const baseGeo = new THREE.CylinderGeometry(26, 33, 22, 16);
    const towerGeo = new THREE.CylinderGeometry(14.5, 23, 168, 16);
    const stripeGeo = new THREE.CylinderGeometry(17.5, 20.1, 46, 16);
    const galleryGeo = new THREE.CylinderGeometry(22, 18.5, 9, 16);
    const railGeo = new THREE.TorusGeometry(20.5, 0.9, 6, 20);
    railGeo.rotateX(Math.PI / 2);
    const lanternGlassGeo = new THREE.CylinderGeometry(11.5, 11.5, 22, 14);
    const coreGeo = new THREE.CylinderGeometry(5.5, 5.5, 14, 10);
    const capGeo = new THREE.ConeGeometry(16, 17, 14);
    const beamGeo = new THREE.ConeGeometry(96, 680, 16, 1, true);
    beamGeo.translate(0, -340, 0);
    beamGeo.rotateZ(Math.PI / 2);

    this.geos.push(baseGeo, towerGeo, stripeGeo, galleryGeo, railGeo, lanternGlassGeo, coreGeo, capGeo, beamGeo);

    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x4a5560, roughness: 0.88, metalness: 0.05 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xdfe6ea, roughness: 0.68, metalness: 0.05 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xb8353f, roughness: 0.62, metalness: 0.08 });
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xfff7d4,
      emissive: 0xffe494,
      emissiveIntensity: 3.0,
      roughness: 0.1,
    });
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xffe8a6,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.mats.push(stoneMat, whiteMat, redMat, beaconMat, beamMat);

    const base = new THREE.Mesh(baseGeo, stoneMat);
    base.position.y = 11;
    const tower = new THREE.Mesh(towerGeo, whiteMat);
    tower.position.y = 104;
    const stripe = new THREE.Mesh(stripeGeo, redMat);
    stripe.position.y = 112;
    const gallery = new THREE.Mesh(galleryGeo, stoneMat);
    gallery.position.y = 190;
    const rail = new THREE.Mesh(railGeo, this.darkTrimMat);
    rail.position.y = 198;
    const lanternGlass = new THREE.Mesh(lanternGlassGeo, this.glassMat);
    lanternGlass.position.y = 204;
    const core = new THREE.Mesh(coreGeo, beaconMat);
    core.position.y = 204;
    const cap = new THREE.Mesh(capGeo, redMat);
    cap.position.y = 223;

    const beamPivot = new THREE.Group();
    beamPivot.position.y = 204;
    const beamMesh = new THREE.Mesh(beamGeo, beamMat);
    beamPivot.add(beamMesh);

    group.add(base, tower, stripe, gallery, rail, lanternGlass, core, cap, beamPivot);
    return { group, beamPivot, beamMat };
  }

  public dispose(): void {
    for (const geo of this.geos) geo.dispose();
    for (const mat of this.mats) mat.dispose();
  }
}
