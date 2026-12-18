import * as THREE from 'three';
import type { CharacterSpriteVariant } from '../assets/palette';
import {
  generateCharacterFaceCanvas,
  type CharacterFaceOptions,
} from './faceTextures';
import type { VehicleKind, WeaponId } from '../types';
import { VEHICLE_SPECS } from '../worldData';
import type { EntityLodLevel } from './entityLod';
import { patchCameraDitherFade } from './cameraOcclusion';

export type MadrasOutfitStyle =
  | 'shirt'
  | 'lungi'
  | 'saree'
  | 'bush_shirt'
  | 'khaki_police'
  | 'auto_driver_khaki';

export type MadrasHairStyle =
  | 'short_crop'
  | 'side_parted'
  | 'bun'
  | 'long_braid'
  | 'turban'
  | 'police_cap';

export type MadrasVehicleArchetype =
  | 'ambassador'
  | 'padmini'
  | 'maruti800'
  | 'auto_rickshaw'
  | 'chetak_scooter'
  | 'enfield_bullet'
  | 'contessa'
  | 'police_jeep'
  | 'mtc_bus'
  | 'tata_lorry'
  | 'swat_van'
  | 'speedboat';

export interface CharacterVariation {
  outfitStyle: MadrasOutfitStyle;
  hairStyle: MadrasHairStyle;
  skinHex: string;
  skinInt: number;
  hairInt: number;
  shirtInt: number;
  pantsInt: number;
  accentInt: number;
  heightScale: number;
  moustache: 'none' | 'thin' | 'bushy';
  sunglasses: boolean;
  bindi: boolean;
  ageLines: boolean;
}

export interface ThreeModelTextures {
  clothNormalMap?: THREE.Texture;
  carFlakeNormalMap?: THREE.Texture;
  carWearRoughnessMap?: THREE.Texture;
  tireTreadNormalMap?: THREE.Texture;
  createTnNumberPlateTexture?: (plateText: string, isCommercial?: boolean) => THREE.CanvasTexture;
}

export interface VehicleRig {
  group: THREE.Group;
  bodyPivot: THREE.Group;
  proceduralRoot: THREE.Group;
  kind: VehicleKind;
  archetype: MadrasVehicleArchetype;
  wheels: THREE.Object3D[];
  frontWheelPivots: THREE.Group[];
  chassisMat: THREE.MeshPhysicalMaterial;
  brakeLightMat: THREE.MeshStandardMaterial;
  headlightMat: THREE.MeshStandardMaterial;
  indicatorLeftMat: THREE.MeshStandardMaterial;
  indicatorRightMat: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshPhysicalMaterial;
  baseColor: THREE.Color;
  baseRoughness: number;
  baseClearcoat: number;
  baseClearcoatRoughness: number;
  headlightCones: THREE.Mesh[];
  lightbarRed?: THREE.Mesh;
  lightbarBlue?: THREE.Mesh;
  sirenRedMat?: THREE.MeshStandardMaterial;
  sirenBlueMat?: THREE.MeshStandardMaterial;
  wakeMesh?: THREE.Mesh;
  glbRoot?: THREE.Object3D | null;
  isGlbReplaced?: boolean;
  isTwoWheeler?: boolean;
  customAssetId?: string;
  /** Stage 2: Pre-cached glass meshes for lazy per-vehicle cracked-windshield damage cloning. */
  glassMeshes: THREE.Mesh[];
  glassClonedForDamage: boolean;
  damageTier: number;
  /** Stage 2: Seated RHD driver silhouette toggled on occupied vehicles (hidden when parked/Low tier). */
  driverGroup: THREE.Group;
  driverShirtMat: THREE.MeshStandardMaterial;
  defaultDriverShirtHex: number;
  /** Stage 2: Pre-cached LOD0 fine detail meshes hidden at LOD1/LOD2 without scene-graph traversal. */
  lodDetailMeshes: THREE.Object3D[];
  /** Stage 2: Pre-cached shadow-casting meshes toggled off at LOD2+. */
  shadowCasters: THREE.Mesh[];
  currentLod: EntityLodLevel;
  // Kinematic suspension & moving-part state (zero per-frame allocations)
  prevSpeed: number;
  prevAngle: number;
  suspPitch: number;
  suspRoll: number;
  steerAngle: number;
  leftDoorPivot?: THREE.Group;
  rightDoorPivot?: THREE.Group;
  steeringWheel?: THREE.Object3D;
  driverArmL?: THREE.Object3D;
  driverArmR?: THREE.Object3D;
  doorOpenAmount: number;
}

export interface GlbHumanoidBoneSet {
  hips: THREE.Bone | null;
  spine: THREE.Bone | null;
  chest: THREE.Bone | null;
  head: THREE.Bone | null;
  armL: THREE.Bone | null;
  forearmL: THREE.Bone | null;
  armR: THREE.Bone | null;
  forearmR: THREE.Bone | null;
  handR: THREE.Bone | null;
  thighL: THREE.Bone | null;
  shinL: THREE.Bone | null;
  thighR: THREE.Bone | null;
  shinR: THREE.Bone | null;
  hipsRestY: number;
}

export interface CharacterRig {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  proceduralRoot: THREE.Group;
  pelvisGroup: THREE.Group;
  torsoGroup: THREE.Group;
  shoulderGroup: THREE.Group;
  headGroup: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightKnee: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftElbow: THREE.Group;
  rightElbow: THREE.Group;
  /** Articulated wrist/hand sockets parented to elbows so weapons & props track arm kinematics. */
  rightHandSocket?: THREE.Group;
  leftHandSocket?: THREE.Group;
  weaponGroup: THREE.Group;
  weaponMeshes: {
    pipe: THREE.Object3D;
    pistol: THREE.Object3D;
    smg: THREE.Object3D;
    shotgun: THREE.Object3D;
    throwable: THREE.Object3D;
    grenade?: THREE.Object3D;
  };
  /** Animated gun sub-parts for blowback slide, SMG bolt, and shotgun pump cycling. */
  weaponSlideMesh?: THREE.Object3D;
  weaponSmgBoltMesh?: THREE.Object3D;
  weaponShotgunPumpMesh?: THREE.Object3D;
  /** 3D muzzle flash star attached to weaponGroup and repositioned per gun barrel length. */
  weaponMuzzleFlash?: THREE.Mesh;
  weaponMuzzleFlashMat?: THREE.MeshBasicMaterial;
  /** Curved translucent melee swing motion-arc trail attached to rightHandSocket. */
  meleeTrailMesh?: THREE.Mesh;
  meleeTrailMat?: THREE.MeshBasicMaterial;
  umbrellaGroup: THREE.Group;
  umbrellaCanopyMat: THREE.MeshStandardMaterial;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  shirtMat: THREE.MeshStandardMaterial;
  pantsMat: THREE.MeshStandardMaterial;
  baseShirtColor: THREE.Color;
  outfitStyle: MadrasOutfitStyle;
  hairStyle: MadrasHairStyle;
  heightScale: number;
  glbMixer?: THREE.AnimationMixer | null;
  glbClips?: THREE.AnimationClip[];
  glbRoot?: THREE.Object3D | null;
  /** Extracted humanoid skeleton bone maps across all GLB LOD levels for procedural bone animation. */
  glbBoneSets?: GlbHumanoidBoneSet[];
  /** Counter-scaled mount inside GLB hand_r bone holding weaponGroup. */
  glbWeaponMount?: THREE.Group | null;
  isGlbReplaced?: boolean;
  /** Stage 2: Pre-cached LOD0 fine detail meshes hidden at LOD1/LOD2. */
  lodDetailMeshes: THREE.Object3D[];
  /** Stage 2: Pre-cached shadow-casting meshes toggled off at LOD2+. */
  shadowCasters: THREE.Mesh[];
  currentLod: EntityLodLevel;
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

/** Deterministic unsigned 32-bit hash (zero Math.random). */
function hashSeed(seed: number, salt: number): number {
  let h = Math.imul((seed | 0) ^ 0x9e3779b9, 2654435761) ^ Math.imul(salt | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  return h;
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

const SOUTH_INDIAN_SKIN_TONES: ReadonlyArray<{ hex: string; int: number }> = [
  { hex: '#c78d62', int: 0xc78d62 },
  { hex: '#b5794f', int: 0xb5794f },
  { hex: '#9e633c', int: 0x9e633c },
  { hex: '#87502e', int: 0x87502e },
  { hex: '#d19b72', int: 0xd19b72 },
  { hex: '#78462a', int: 0x78462a },
];

const MADRAS_SHIRT_COLORS = [
  0xd8d3c6, // crisp Madras cotton ivory
  0x4f788f, // coastal slate blue
  0xc97b42, // warm marigold ochre
  0x2e7a6d, // Bay teal
  0xa84852, // muted rose-crimson
  0x667d54, // tropical sage
  0xb8964c, // mustard linen
  0x575b78, // evening indigo
];

const MADRAS_SAREE_COLORS = [
  0xb8334e, // Kanchipuram crimson silk
  0x1d6f78, // peacock blue-green
  0xc47e2b, // temple turmeric gold
  0x7a346e, // deep aubergine silk
  0x2c6e49, // banana-leaf green
  0xc95542, // vermilion coral
];

const MADRAS_LUNGI_COLORS = [
  0x2b4a62, // classic indigo check
  0x6d323a, // maroon Madras plaid
  0x2f5e48, // bottle green check
  0xdfd8c6, // white cotton veshti
];

const MADRAS_CAR_PAINTS = [
  0xd6cfc0, // classic cream Ambassador
  0x23384c, // coastal slate navy
  0x7c2d2e, // maroon enamel
  0x3b594b, // British racing / Madras olive green
  0xc48b3b, // ochre vintage sedan
  0x5e6770, // steel grey
  0x354d6b, // Maruti sky-steel blue
];

/**
 * Deterministically maps (seed, variant) to a 1987 Madras character outfit, skin tone,
 * sculpted hair style, facial features, and +-6% height scale. Zero Math.random().
 */
export function resolveCharacterVariation(
  seed: number,
  variant: CharacterSpriteVariant,
  isBoss = false
): CharacterVariation {
  const h0 = hashSeed(seed, 11);
  const h1 = hashSeed(seed, 29);
  const h2 = hashSeed(seed, 47);
  const h3 = hashSeed(seed, 71);

  const skin = SOUTH_INDIAN_SKIN_TONES[h0 % SOUTH_INDIAN_SKIN_TONES.length] ?? SOUTH_INDIAN_SKIN_TONES[0];
  // +-6% height scale (0.94 .. 1.06)
  const rawHeight = 0.94 + ((h3 % 121) / 1000);

  if (variant.startsWith('kai')) {
    const shirtMap: Record<string, number> = {
      kai: 0x1e8ca6,
      kai_amber: 0xc9732e,
      kai_pink: 0xb8336a,
      kai_stealth: 0x26313d,
    };
    const pantsMap: Record<string, number> = {
      kai: 0x1c2530,
      kai_amber: 0x242b33,
      kai_pink: 0x1d1d2b,
      kai_stealth: 0x141a21,
    };
    return {
      outfitStyle: 'shirt',
      hairStyle: 'side_parted',
      skinHex: '#b87d52',
      skinInt: 0xb87d52,
      hairInt: 0x141214,
      shirtInt: shirtMap[variant] ?? 0x1e8ca6,
      pantsInt: pantsMap[variant] ?? 0x1c2530,
      accentInt: 0xd4a24c,
      heightScale: 1.01,
      moustache: 'thin',
      sunglasses: true,
      bindi: false,
      ageLines: false,
    };
  }

  if (variant === 'police') {
    return {
      outfitStyle: 'khaki_police',
      hairStyle: 'police_cap',
      skinHex: skin.hex,
      skinInt: skin.int,
      hairInt: 0x181618,
      shirtInt: 0xb59b68,
      pantsInt: 0x8f794f,
      accentInt: 0x3b2416, // Sam Browne leather belt
      heightScale: rawHeight,
      moustache: (h1 % 10) < 8 ? 'bushy' : 'thin',
      sunglasses: (h2 % 4) === 0,
      bindi: false,
      ageLines: (h2 % 3) === 0,
    };
  }

  if (variant === 'boss_rathnavel' || isBoss) {
    return {
      outfitStyle: 'bush_shirt',
      hairStyle: 'side_parted',
      skinHex: '#a86f46',
      skinInt: 0xa86f46,
      hairInt: 0x6f7378, // distinguished salt-and-pepper cinema villain hair
      shirtInt: 0xe6dec8,
      pantsInt: 0xd8d0ba,
      accentInt: 0x8c1c2c, // crimson silk cravat/tie
      heightScale: 1.06,
      moustache: 'bushy',
      sunglasses: true,
      bindi: false,
      ageLines: true,
    };
  }

  if (variant === 'ally') {
    return {
      outfitStyle: 'bush_shirt',
      hairStyle: 'side_parted',
      skinHex: skin.hex,
      skinInt: skin.int,
      hairInt: 0x181516,
      shirtInt: 0x287a60,
      pantsInt: 0x222c33,
      accentInt: 0xc9963e,
      heightScale: rawHeight,
      moustache: 'thin',
      sunglasses: false,
      bindi: false,
      ageLines: false,
    };
  }

  if (variant === 'enemy_guard' || variant === 'enemy_shark' || variant === 'enemy_zafar') {
    const enemyShirt =
      variant === 'enemy_guard' ? 0x8f2938 : variant === 'enemy_shark' ? 0x6b3a7d : 0xa66328;
    const outfit: MadrasOutfitStyle = (h1 % 3) === 0 ? 'bush_shirt' : 'shirt';
    return {
      outfitStyle: outfit,
      hairStyle: (h2 % 2) === 0 ? 'side_parted' : 'short_crop',
      skinHex: skin.hex,
      skinInt: skin.int,
      hairInt: 0x151314,
      shirtInt: enemyShirt,
      pantsInt: 0x1d2229,
      accentInt: 0xc98a2e,
      heightScale: rawHeight,
      moustache: (h1 % 2) === 0 ? 'bushy' : 'thin',
      sunglasses: (h2 % 3) === 0,
      bindi: false,
      ageLines: (h3 % 3) === 0,
    };
  }

  // Rich 1987 Madras pedestrian variety: sarees, lungis, bush-shirts, auto-driver khaki, collared shirts
  if (variant === 'civilian_b') {
    const isSaree = (h1 % 10) < 7;
    if (isSaree) {
      const sareeCol = MADRAS_SAREE_COLORS[h2 % MADRAS_SAREE_COLORS.length] ?? 0xb8334e;
      return {
        outfitStyle: 'saree',
        hairStyle: (h0 % 2) === 0 ? 'bun' : 'long_braid',
        skinHex: skin.hex,
        skinInt: skin.int,
        hairInt: 0x121012,
        shirtInt: sareeCol,
        pantsInt: sareeCol,
        accentInt: 0xd4a53d, // woven gold zari border
        heightScale: Math.max(0.94, rawHeight - 0.03),
        moustache: 'none',
        sunglasses: false,
        bindi: true,
        ageLines: (h3 % 4) === 0,
      };
    }
  }

  const roll = h1 % 10;
  let outfitStyle: MadrasOutfitStyle = 'shirt';
  if (roll < 3) outfitStyle = 'lungi';
  else if (roll < 5) outfitStyle = 'bush_shirt';
  else if (roll === 5) outfitStyle = 'auto_driver_khaki';
  else if (roll === 6) outfitStyle = 'saree';

  if (outfitStyle === 'saree') {
    const sareeCol = MADRAS_SAREE_COLORS[h2 % MADRAS_SAREE_COLORS.length] ?? 0x1d6f78;
    return {
      outfitStyle: 'saree',
      hairStyle: (h0 % 2) === 0 ? 'bun' : 'long_braid',
      skinHex: skin.hex,
      skinInt: skin.int,
      hairInt: 0x121012,
      shirtInt: sareeCol,
      pantsInt: sareeCol,
      accentInt: 0xd8aa42,
      heightScale: Math.max(0.94, rawHeight - 0.03),
      moustache: 'none',
      sunglasses: false,
      bindi: true,
      ageLines: (h3 % 4) === 0,
    };
  }

  if (outfitStyle === 'auto_driver_khaki') {
    return {
      outfitStyle: 'auto_driver_khaki',
      hairStyle: (h2 % 5) === 0 ? 'turban' : 'short_crop',
      skinHex: skin.hex,
      skinInt: skin.int,
      hairInt: 0x171416,
      shirtInt: 0xb09664,
      pantsInt: 0x262d36,
      accentInt: 0xe6b422,
      heightScale: rawHeight,
      moustache: 'bushy',
      sunglasses: false,
      bindi: false,
      ageLines: (h3 % 3) === 0,
    };
  }

  const shirtInt = MADRAS_SHIRT_COLORS[h2 % MADRAS_SHIRT_COLORS.length] ?? 0x4f788f;
  const pantsInt =
    outfitStyle === 'lungi'
      ? MADRAS_LUNGI_COLORS[h0 % MADRAS_LUNGI_COLORS.length] ?? 0x2b4a62
      : (h0 % 2) === 0
        ? 0x242c36
        : 0x3a322c;

  let hairStyle: MadrasHairStyle = (h2 % 2) === 0 ? 'side_parted' : 'short_crop';
  if (outfitStyle === 'lungi' && (h3 % 5) === 0) {
    hairStyle = 'turban';
  }

  return {
    outfitStyle,
    hairStyle,
    skinHex: skin.hex,
    skinInt: skin.int,
    hairInt: (h3 % 8) === 0 ? 0x5c6066 : 0x161315,
    shirtInt,
    pantsInt,
    accentInt: 0xd4c6a8,
    heightScale: rawHeight,
    moustache: (h1 % 3) === 0 ? 'bushy' : (h1 % 3) === 1 ? 'thin' : 'none',
    sunglasses: (h3 % 9) === 0,
    bindi: false,
    ageLines: (h3 % 5) === 0,
  };
}

/**
 * Deterministically selects one of the 10 iconic 1987 Madras vehicle silhouettes (+ SWAT van & speedboat)
 * from (kind, seed) while preserving all existing VehicleKind physics & collision footprints.
 */
export function resolveVehicleArchetype(kind: VehicleKind, seed = 0): MadrasVehicleArchetype {
  const h = hashSeed(seed, 97);
  switch (kind) {
    case 'speedboat':
      return 'speedboat';
    case 'auto_rickshaw':
      return 'auto_rickshaw';
    case 'sports_coupe':
      return 'contessa';
    case 'gold_truck':
      return 'tata_lorry';
    case 'scooter':
      return (h % 2) === 0 ? 'chetak_scooter' : 'enfield_bullet';
    case 'taxi':
      return (h % 2) === 0 ? 'ambassador' : 'padmini';
    case 'police_cruiser':
      return (h % 2) === 0 ? 'ambassador' : 'police_jeep';
    case 'armoured_van':
      return (h % 3) === 0 ? 'swat_van' : 'mtc_bus';
    case 'rusty_sedan':
    default: {
      const m = h % 3;
      if (m === 0) return 'ambassador';
      if (m === 1) return 'padmini';
      return 'maruti800';
    }
  }
}

/** Deterministic 1987 Madras license plate text, e.g. "TN 01 A 4821". */
export function formatMadrasPlate(seed: number, archetype: MadrasVehicleArchetype): {
  text: string;
  isCommercial: boolean;
} {
  const h = hashSeed(seed, 131);
  const seriesLetters = 'ABCDEFGHKLMNPRST';
  const letter = seriesLetters[h % seriesLetters.length] ?? 'A';
  const num = 1000 + ((h >>> 6) % 8999);
  const isCommercial =
    archetype === 'auto_rickshaw' ||
    archetype === 'mtc_bus' ||
    archetype === 'tata_lorry';
  return {
    text: `TN 01 ${letter} ${num}`,
    isCommercial,
  };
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

  for (let gi = 0; gi < nonIndexed.length; gi++) {
    const g = nonIndexed[gi];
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
    if (g !== geos[gi]) {
      g.dispose();
    }
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  return merged;
}

/**
 * Builds realistic curved coastal coconut palm tree geometries (curved trunk + 11 arching pinnate fronds + coconuts).
 */
export function createCurvedPalmGeometries(): PalmInstancedGeometries {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(2.8, 18, 1.2),
    new THREE.Vector3(6.5, 40, 2.4),
    new THREE.Vector3(9.0, 62, 3.0),
  ]);
  const trunkGeo = new THREE.TubeGeometry(curve, 12, 3.0, 8, false);
  const tPos = trunkGeo.attributes.position;
  for (let i = 0; i < tPos.count; i++) {
    const y = tPos.getY(i);
    const t = Math.max(0, Math.min(1, y / 62));
    const center = curve.getPoint(t);
    const scale = 1.48 - t * 0.78 + Math.sin(t * 28) * 0.06;
    tPos.setXYZ(
      i,
      center.x + (tPos.getX(i) - center.x) * scale,
      y,
      center.z + (tPos.getZ(i) - center.z) * scale
    );
  }
  trunkGeo.computeVertexNormals();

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
      const vDrop = Math.abs(lateral) * 2.2;
      return [
        crownX + cosY * dist + sideX * lateral * wScale,
        crownY + archY - vDrop,
        crownZ + sinY * dist + sideZ * lateral * wScale,
      ];
    };

    for (let i = 0; i < segs; i++) {
      const s0 = i / segs;
      const s1 = (i + 1) / segs;
      const c0 = pt(s0, 0);
      const l0 = pt(s0, -1);
      const c1 = pt(s1, 0);
      const l1 = pt(s1, -1);
      verts.push(...c0, ...l0, ...c1, ...l0, ...l1, ...c1);
      const r0 = pt(s0, 1);
      const r1 = pt(s1, 1);
      verts.push(...c0, ...c1, ...r0, ...r0, ...c1, ...r1);
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    g.computeVertexNormals();
    return g;
  };

  for (let i = 0; i < 6; i++) {
    const yaw = (i / 6) * Math.PI * 2 + 0.15;
    frondGeos.push(makeFrond(yaw, 34, 10, 18, 5.2));
  }
  for (let i = 0; i < 5; i++) {
    const yaw = (i / 5) * Math.PI * 2 + 0.55;
    frondGeos.push(makeFrond(yaw, 25, 16, 8, 4.4));
  }

  const crownGeo = mergeSimpleGeometries(frondGeos);
  for (const g of frondGeos) g.dispose();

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
 * Builds realistic galvanized cobra-head highway streetlamp geometries.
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
 * Builds a smoothly beveled extruded automotive profile along local +X (front) centered in Z (width).
 */
function buildExtrudedProfile(
  pts: Array<[number, number]>,
  width: number,
  bevelSize = 1.25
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
    bevelSize: bevelSize * 0.72,
    bevelSegments: 3,
  });
  geo.translate(0, 0, -innerDepth / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Shared reusable geometries & materials for realistic composite 1987 Madras 3D vehicles
 * and 7.5-heads-tall anatomical characters (with clean procedural-to-GLB attachment hooks).
 */
export class ThreeModelFactory {
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly mats: THREE.Material[] = [];
  private readonly textures: THREE.Texture[] = [];
  private readonly faceMatCache = new Map<string, THREE.MeshStandardMaterial>();
  private readonly skinMatCache = new Map<number, THREE.MeshStandardMaterial>();
  private readonly hairMatCache = new Map<number, THREE.MeshStandardMaterial>();
  private readonly plateMatCache = new Map<string, THREE.MeshStandardMaterial>();

  private readonly clothNormalMap?: THREE.Texture;
  private readonly carFlakeNormalMap?: THREE.Texture;
  private readonly carWearRoughnessMap?: THREE.Texture;
  private readonly createTnPlateTex?: (plateText: string, isCommercial?: boolean) => THREE.CanvasTexture;

  // Shared automotive geometries & materials
  private readonly wheelGeo: THREE.CylinderGeometry;
  private readonly rimOuterGeo: THREE.CylinderGeometry;
  private readonly rimHubGeo: THREE.CylinderGeometry;
  private readonly wheelArchGeo: THREE.TorusGeometry;
  private readonly headlightConeGeo: THREE.ConeGeometry;
  private readonly tireMat: THREE.MeshStandardMaterial;
  private readonly rimMat: THREE.MeshStandardMaterial;
  private readonly chromeMat: THREE.MeshStandardMaterial;
  private readonly darkTrimMat: THREE.MeshStandardMaterial;
  private readonly exhaustMat: THREE.MeshStandardMaterial;
  private readonly glassMat: THREE.MeshPhysicalMaterial;
  private readonly interiorMat: THREE.MeshStandardMaterial;
  private readonly seatFabricMat: THREE.MeshStandardMaterial;
  private readonly headlightMat: THREE.MeshStandardMaterial;
  private readonly headlightBeamMat: THREE.MeshBasicMaterial;
  private readonly licensePlateFallbackMat: THREE.MeshStandardMaterial;
  private readonly teakMat: THREE.MeshStandardMaterial;
  private readonly canvasCanopyMat: THREE.MeshStandardMaterial;
  private readonly contactShadowGeo: THREE.PlaneGeometry;
  private readonly contactShadowMat: THREE.MeshBasicMaterial;

  // Shared 7.5-heads anatomical character geometries (24.4 wu adult = 1.80 m, Blender-contoured lathe limbs)
  private readonly thighGeo: THREE.BufferGeometry;
  private readonly calfGeo: THREE.BufferGeometry;
  private readonly kneeCapGeo: THREE.SphereGeometry;
  private readonly shoeSoleGeo: THREE.BoxGeometry;
  private readonly shoeUpperGeo: THREE.SphereGeometry;
  private readonly shoeHeelGeo: THREE.BoxGeometry;
  private readonly upperArmGeo: THREE.BufferGeometry;
  private readonly sleeveCuffGeo: THREE.CylinderGeometry;
  private readonly elbowJointGeo: THREE.SphereGeometry;
  private readonly forearmGeo: THREE.BufferGeometry;
  private readonly deltoidGeo: THREE.SphereGeometry;
  private readonly handPalmGeo: THREE.BoxGeometry;
  private readonly handFingersGeo: THREE.BoxGeometry;
  private readonly handThumbGeo: THREE.BoxGeometry;
  private readonly torsoChestGeo: THREE.BufferGeometry;
  private readonly torsoWaistGeo: THREE.BufferGeometry;
  private readonly pelvisGeo: THREE.BufferGeometry;
  private readonly beltGeo: THREE.CylinderGeometry;
  private readonly collarGeo: THREE.CylinderGeometry;
  private readonly neckGeo: THREE.CylinderGeometry;
  private readonly headCraniumGeo: THREE.SphereGeometry;
  private readonly jawGeo: THREE.SphereGeometry;
  private readonly noseGeo: THREE.ConeGeometry;
  private readonly earGeo: THREE.SphereGeometry;
  private readonly browRidgeGeo: THREE.BoxGeometry;
  private readonly hairShortGeo: THREE.SphereGeometry;
  private readonly hairPompadourGeo: THREE.SphereGeometry;
  private readonly hairBunGeo: THREE.SphereGeometry;
  private readonly hairBraidGeo: THREE.CapsuleGeometry;
  private readonly turbanBaseGeo: THREE.TorusGeometry;
  private readonly turbanCrownGeo: THREE.SphereGeometry;
  private readonly shadesGeo: THREE.BoxGeometry;
  private readonly lungiSkirtGeo: THREE.CylinderGeometry;
  private readonly sareeSkirtGeo: THREE.CylinderGeometry;
  private readonly umbrellaDomeGeo: THREE.ConeGeometry;
  private readonly umbrellaPoleGeo: THREE.CylinderGeometry;
  private readonly ringGeo: THREE.RingGeometry;
  private readonly muzzleStarGeo: THREE.BufferGeometry;
  private readonly meleeArcGeo: THREE.RingGeometry;
  private readonly shoeMat: THREE.MeshStandardMaterial;
  private readonly leatherMat: THREE.MeshStandardMaterial;
  private readonly weaponMetalMat: THREE.MeshStandardMaterial;
  private readonly weaponBluedMat: THREE.MeshStandardMaterial;
  private readonly weaponGripMat: THREE.MeshStandardMaterial;
  private readonly grenadeOliveMat: THREE.MeshStandardMaterial;
  private readonly molotovGlassMat: THREE.MeshPhysicalMaterial;
  private readonly woodStockMat: THREE.MeshStandardMaterial;
  private readonly flameTipMat: THREE.MeshStandardMaterial;
  private readonly jasmineMat: THREE.MeshStandardMaterial;
  private readonly brassMat: THREE.MeshStandardMaterial;

  constructor(contactShadowTex: THREE.CanvasTexture, extraTextures: ThreeModelTextures = {}) {
    const g = <T extends THREE.BufferGeometry>(geo: T): T => {
      this.geos.push(geo);
      return geo;
    };
    const m = <T extends THREE.Material>(mat: T): T => {
      this.mats.push(mat);
      return mat;
    };

    this.clothNormalMap = extraTextures.clothNormalMap;
    this.carFlakeNormalMap = extraTextures.carFlakeNormalMap;
    this.carWearRoughnessMap = extraTextures.carWearRoughnessMap;
    this.createTnPlateTex = extraTextures.createTnNumberPlateTexture;

    // Automotive tires with tread normal map & sculpted alloy/steel rims
    this.wheelGeo = g(new THREE.CylinderGeometry(5.6, 5.6, 4.3, 20));
    this.rimOuterGeo = g(new THREE.CylinderGeometry(3.6, 3.6, 4.6, 16));
    this.rimHubGeo = g(new THREE.CylinderGeometry(1.5, 1.5, 4.9, 10));
    this.wheelArchGeo = g(new THREE.TorusGeometry(6.6, 0.85, 6, 14, Math.PI));

    this.headlightConeGeo = g(new THREE.ConeGeometry(16, 94, 16, 1, true));
    this.headlightConeGeo.translate(0, -47, 0);
    this.headlightConeGeo.rotateZ(Math.PI / 2);

    this.tireMat = m(
      new THREE.MeshStandardMaterial({
        color: 0x15181c,
        roughness: 0.9,
        metalness: 0.04,
        normalMap: extraTextures.tireTreadNormalMap ?? null,
        normalScale: new THREE.Vector2(0.95, 0.95),
      })
    );
    this.rimMat = m(
      new THREE.MeshStandardMaterial({ color: 0xd8e0e6, roughness: 0.2, metalness: 0.9 })
    );
    this.chromeMat = m(
      new THREE.MeshStandardMaterial({ color: 0xe6edf2, roughness: 0.12, metalness: 0.96 })
    );
    this.darkTrimMat = m(
      new THREE.MeshStandardMaterial({ color: 0x181e24, roughness: 0.72, metalness: 0.22 })
    );
    this.exhaustMat = m(
      new THREE.MeshStandardMaterial({ color: 0x909ba6, roughness: 0.26, metalness: 0.88 })
    );
    this.interiorMat = m(
      new THREE.MeshStandardMaterial({ color: 0x12161c, roughness: 0.9, metalness: 0.04 })
    );
    this.seatFabricMat = m(
      new THREE.MeshStandardMaterial({ color: 0x3b2c24, roughness: 0.88, metalness: 0.02 })
    );
    // Translucent reflective car glass (opacity: 0.35, clearcoat + env map) so interior & driver show through!
    this.glassMat = m(
      new THREE.MeshPhysicalMaterial({
        color: 0x122634,
        roughness: 0.05,
        metalness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        transparent: true,
        opacity: 0.35,
        reflectivity: 0.9,
        envMapIntensity: 1.05,
        depthWrite: false,
      })
    );
    this.headlightMat = m(
      new THREE.MeshStandardMaterial({
        color: 0xfff8e0,
        emissive: 0xfff0c4,
        emissiveIntensity: 2.3,
        roughness: 0.14,
        metalness: 0.1,
      })
    );
    let headlightBeamTex: THREE.CanvasTexture | null = null;
    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = 16;
      canvas.height = 128;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        // v=1 (top of canvas) sits at the lamp apex; v=0 (bottom) fades seamlessly to pure black at the far tip
        const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
        grad.addColorStop(0.0, 'rgba(255, 244, 210, 0.0)');
        grad.addColorStop(0.06, 'rgba(255, 244, 208, 0.85)');
        grad.addColorStop(0.24, 'rgba(255, 236, 188, 0.42)');
        grad.addColorStop(0.55, 'rgba(255, 226, 168, 0.14)');
        grad.addColorStop(0.85, 'rgba(255, 218, 150, 0.03)');
        grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        headlightBeamTex = new THREE.CanvasTexture(canvas);
        headlightBeamTex.colorSpace = THREE.SRGBColorSpace;
        headlightBeamTex.needsUpdate = true;
        this.textures.push(headlightBeamTex);
      }
    }
    this.headlightBeamMat = m(
      new THREE.MeshBasicMaterial({
        color: 0xfff0c4,
        map: headlightBeamTex,
        transparent: true,
        opacity: headlightBeamTex ? 0.22 : 0.06,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.FrontSide,
      })
    );
    this.licensePlateFallbackMat = m(
      new THREE.MeshStandardMaterial({ color: 0xeef2f5, roughness: 0.42, metalness: 0.18 })
    );
    this.teakMat = m(
      new THREE.MeshStandardMaterial({ color: 0x7a4c28, roughness: 0.42, metalness: 0.08 })
    );
    this.canvasCanopyMat = m(
      new THREE.MeshStandardMaterial({
        color: 0x26292e,
        roughness: 0.92,
        metalness: 0.02,
        normalMap: this.clothNormalMap ?? null,
        normalScale: new THREE.Vector2(0.8, 0.8),
      })
    );
    // Stage 2: Patch shared vehicle surfaces with GPU screen-door dither-clip fade when occluding on-foot player
    patchCameraDitherFade(this.tireMat);
    patchCameraDitherFade(this.rimMat);
    patchCameraDitherFade(this.darkTrimMat);
    patchCameraDitherFade(this.chromeMat);
    patchCameraDitherFade(this.exhaustMat);
    patchCameraDitherFade(this.interiorMat);
    patchCameraDitherFade(this.seatFabricMat);
    patchCameraDitherFade(this.glassMat);
    patchCameraDitherFade(this.teakMat);
    patchCameraDitherFade(this.canvasCanopyMat);

    this.contactShadowGeo = g(new THREE.PlaneGeometry(1, 1));
    this.contactShadowGeo.rotateX(-Math.PI / 2);
    this.contactShadowMat = m(
      new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
      })
    );

    // True 7.5-heads sculpted anatomical human geometry library (adult = 24.4 wu = 1.80 m)
    // Lathe profiles ordered ascending in Y for clean outward normals & organic muscle taper.
    const makeLimbLathe = (pts: Array<[number, number]>, segs = 12): THREE.LatheGeometry => {
      const vecs = pts.map(([r, y]) => new THREE.Vector2(r, y));
      const geo = g(new THREE.LatheGeometry(vecs, segs));
      geo.computeVertexNormals();
      return geo;
    };

    // Muscular sculpted thigh (hip y=0 -> knee y=-5.35, subtle quadriceps fullness & knee taper)
    this.thighGeo = makeLimbLathe([
      [0.01, -5.48],
      [0.72, -5.22],
      [0.82, -4.35],
      [0.98, -2.75],
      [1.10, -1.05],
      [1.04, -0.15],
      [0.62, 0.28],
      [0.01, 0.36],
    ], 12);
    this.thighGeo.scale(1.06, 1.0, 0.96);

    // Sculpted calf with anatomical gastrocnemius swell tapering cleanly into ankle
    this.calfGeo = makeLimbLathe([
      [0.01, -4.78],
      [0.50, -4.55],
      [0.55, -3.55],
      [0.84, -1.75],
      [0.86, -0.95],
      [0.74, -0.15],
      [0.42, 0.25],
      [0.01, 0.32],
    ], 12);
    this.calfGeo.scale(1.04, 1.0, 0.94);

    this.kneeCapGeo = g(new THREE.SphereGeometry(0.76, 10, 8));
    this.kneeCapGeo.scale(0.95, 0.92, 0.88);
    this.kneeCapGeo.translate(0.18, 0.05, 0);

    this.shoeSoleGeo = g(new THREE.BoxGeometry(3.25, 0.66, 1.52));
    this.shoeSoleGeo.translate(0.66, -4.91, 0);
    this.shoeUpperGeo = g(new THREE.SphereGeometry(0.9, 12, 8));
    this.shoeUpperGeo.scale(1.74, 0.72, 0.85);
    this.shoeUpperGeo.translate(0.76, -4.46, 0);
    this.shoeHeelGeo = g(new THREE.BoxGeometry(1.18, 0.92, 1.38));
    this.shoeHeelGeo.translate(-0.34, -4.42, 0);

    // Sculpted deltoid, tapered bicep/tricep upper arm, rolled sleeve cuff, elbow & tapered forearm
    this.deltoidGeo = g(new THREE.SphereGeometry(0.98, 12, 10));
    this.deltoidGeo.scale(0.98, 1.08, 0.90);

    this.upperArmGeo = makeLimbLathe([
      [0.01, -3.92],
      [0.58, -3.72],
      [0.68, -2.85],
      [0.80, -1.65],
      [0.86, -0.55],
      [0.62, 0.16],
      [0.01, 0.24],
    ], 12);
    this.upperArmGeo.scale(1.04, 1.0, 0.96);

    this.sleeveCuffGeo = g(new THREE.CylinderGeometry(0.77, 0.81, 0.56, 12));
    this.sleeveCuffGeo.translate(0, -2.75, 0);

    this.elbowJointGeo = g(new THREE.SphereGeometry(0.60, 10, 8));
    this.elbowJointGeo.scale(0.96, 0.92, 0.94);

    this.forearmGeo = makeLimbLathe([
      [0.01, -3.52],
      [0.44, -3.38],
      [0.50, -2.45],
      [0.66, -1.15],
      [0.63, -0.25],
      [0.44, 0.18],
      [0.01, 0.24],
    ], 12);
    this.forearmGeo.scale(1.02, 1.0, 0.92);

    this.handPalmGeo = g(new THREE.BoxGeometry(0.84, 0.92, 0.56));
    this.handPalmGeo.translate(0.10, -3.68, 0);
    this.handFingersGeo = g(new THREE.BoxGeometry(0.76, 0.62, 0.52));
    this.handFingersGeo.rotateZ(0.24);
    this.handFingersGeo.translate(0.24, -4.18, 0);
    this.handThumbGeo = g(new THREE.BoxGeometry(0.46, 0.64, 0.34));
    this.handThumbGeo.rotateZ(-0.28);
    this.handThumbGeo.translate(0.54, -3.52, 0.18);

    // Sculpted V-tapered athletic chest + organic waist + anatomical pelvis
    this.torsoChestGeo = makeLimbLathe([
      [0.01, -2.35],
      [1.82, -2.18],
      [2.16, -0.85],
      [2.46, 0.85],
      [2.42, 1.82],
      [1.82, 2.28],
      [0.01, 2.38],
    ], 16);
    this.torsoChestGeo.scale(0.76, 1.0, 1.15);

    this.torsoWaistGeo = makeLimbLathe([
      [0.01, -1.38],
      [2.04, -1.22],
      [1.88, 0.05],
      [1.92, 1.24],
      [0.01, 1.38],
    ], 14);
    this.torsoWaistGeo.scale(0.74, 1.0, 1.05);

    this.pelvisGeo = makeLimbLathe([
      [0.01, -1.15],
      [1.82, -0.96],
      [2.12, 0.12],
      [2.06, 1.02],
      [0.01, 1.15],
    ], 14);
    this.pelvisGeo.scale(0.76, 1.0, 1.06);

    this.beltGeo = g(new THREE.CylinderGeometry(2.14, 2.16, 0.72, 14));
    this.beltGeo.scale(0.76, 1.0, 1.07);
    this.collarGeo = g(new THREE.CylinderGeometry(1.26, 1.88, 0.92, 12));
    this.neckGeo = g(new THREE.CylinderGeometry(0.78, 0.96, 1.9, 10));

    // Sculpted head anatomy: oval cranium + tapered jaw + nose + ears + brow ridge
    this.headCraniumGeo = g(new THREE.SphereGeometry(1.48, 16, 12));
    this.headCraniumGeo.scale(1.02, 1.16, 0.88);
    this.jawGeo = g(new THREE.SphereGeometry(1.12, 12, 10));
    this.jawGeo.scale(1.0, 0.96, 0.8);
    this.noseGeo = g(new THREE.ConeGeometry(0.32, 0.78, 6));
    this.noseGeo.rotateZ(-Math.PI / 2);
    this.earGeo = g(new THREE.SphereGeometry(0.36, 8, 6));
    this.earGeo.scale(0.52, 1.15, 0.42);
    this.browRidgeGeo = g(new THREE.BoxGeometry(0.4, 0.28, 1.56));

    // Sculpted 3D hair & headgear library
    this.hairShortGeo = g(new THREE.SphereGeometry(1.56, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56));
    this.hairShortGeo.scale(1.03, 1.12, 0.91);
    this.hairPompadourGeo = g(new THREE.SphereGeometry(1.62, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.54));
    this.hairPompadourGeo.scale(1.12, 1.18, 0.94);
    this.hairBunGeo = g(new THREE.SphereGeometry(0.84, 10, 8));
    this.hairBraidGeo = g(new THREE.CapsuleGeometry(0.36, 3.6, 4, 8));
    this.turbanBaseGeo = g(new THREE.TorusGeometry(1.42, 0.52, 8, 16));
    this.turbanBaseGeo.rotateX(Math.PI / 2);
    this.turbanCrownGeo = g(new THREE.SphereGeometry(1.5, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52));
    this.shadesGeo = g(new THREE.BoxGeometry(0.44, 0.5, 2.08));

    // Draped Madras cloth skirts (lungi / veshti & pleated saree) fitted to athletic proportions
    this.lungiSkirtGeo = g(new THREE.CylinderGeometry(2.12, 2.38, 9.2, 14, 1, false));
    this.lungiSkirtGeo.scale(0.75, 1.0, 1.06);
    this.sareeSkirtGeo = g(new THREE.CylinderGeometry(2.05, 2.82, 10.0, 16, 1, false));
    this.sareeSkirtGeo.scale(0.76, 1.0, 1.08);

    this.umbrellaDomeGeo = g(new THREE.ConeGeometry(13.5, 5.2, 10));
    this.umbrellaPoleGeo = g(new THREE.CylinderGeometry(0.4, 0.4, 13, 6));
    this.ringGeo = g(new THREE.RingGeometry(12.2, 14.8, 24));
    this.ringGeo.rotateX(-Math.PI / 2);

    // 3D Star-Cone Muzzle Flash Geometry (crossed flame fins + core cone along +X)
    const mfCore = new THREE.ConeGeometry(1.45, 5.4, 6);
    mfCore.rotateZ(-Math.PI / 2);
    mfCore.translate(2.5, 0, 0);
    const mfFinA = new THREE.ConeGeometry(2.35, 3.2, 4);
    mfFinA.scale(1.0, 1.0, 0.22);
    mfFinA.rotateZ(-Math.PI / 2);
    mfFinA.translate(1.3, 0, 0);
    const mfFinB = new THREE.ConeGeometry(2.35, 3.2, 4);
    mfFinB.scale(0.22, 1.0, 1.0);
    mfFinB.rotateZ(-Math.PI / 2);
    mfFinB.translate(1.3, 0, 0);
    this.muzzleStarGeo = g(mergeSimpleGeometries([mfCore, mfFinA, mfFinB]));
    mfCore.dispose();
    mfFinA.dispose();
    mfFinB.dispose();

    // Curved melee swing-arc trail geometry (subtle motion smear on pipe/fist swings)
    this.meleeArcGeo = g(new THREE.RingGeometry(4.2, 11.4, 14, 1, -Math.PI * 0.45, Math.PI * 0.9));
    this.meleeArcGeo.rotateX(-Math.PI * 0.5);

    this.shoeMat = m(
      new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.62, metalness: 0.14 })
    );
    this.leatherMat = m(
      new THREE.MeshStandardMaterial({ color: 0x2b1d15, roughness: 0.54, metalness: 0.1 })
    );
    this.weaponMetalMat = m(
      new THREE.MeshStandardMaterial({ color: 0x303942, roughness: 0.28, metalness: 0.88 })
    );
    this.weaponBluedMat = m(
      new THREE.MeshStandardMaterial({ color: 0x1d252e, roughness: 0.22, metalness: 0.92 })
    );
    this.weaponGripMat = m(
      new THREE.MeshStandardMaterial({ color: 0x181b1f, roughness: 0.84, metalness: 0.08 })
    );
    this.grenadeOliveMat = m(
      new THREE.MeshStandardMaterial({ color: 0x3b4a2e, roughness: 0.66, metalness: 0.24 })
    );
    this.molotovGlassMat = m(
      new THREE.MeshPhysicalMaterial({
        color: 0x38663a,
        roughness: 0.12,
        metalness: 0.05,
        clearcoat: 0.9,
        transparent: true,
        opacity: 0.78,
      })
    );
    this.woodStockMat = m(
      new THREE.MeshStandardMaterial({ color: 0x693c20, roughness: 0.56, metalness: 0.06 })
    );
    this.flameTipMat = m(
      new THREE.MeshStandardMaterial({
        color: 0xffb347,
        emissive: 0xff5e14,
        emissiveIntensity: 2.0,
        roughness: 0.35,
      })
    );
    this.jasmineMat = m(
      new THREE.MeshStandardMaterial({ color: 0xf4f1e4, roughness: 0.78, metalness: 0.02 })
    );
    this.brassMat = m(
      new THREE.MeshStandardMaterial({ color: 0xd9b154, roughness: 0.24, metalness: 0.88 })
    );
  }

  private getSkinMat(skinInt: number): THREE.MeshStandardMaterial {
    const existing = this.skinMatCache.get(skinInt);
    if (existing) return existing;
    const mat = new THREE.MeshStandardMaterial({
      color: skinInt,
      roughness: 0.72,
      metalness: 0.01,
    });
    this.mats.push(mat);
    this.skinMatCache.set(skinInt, mat);
    return mat;
  }

  private getHairMat(hairInt: number): THREE.MeshStandardMaterial {
    const existing = this.hairMatCache.get(hairInt);
    if (existing) return existing;
    const mat = new THREE.MeshStandardMaterial({
      color: hairInt,
      roughness: 0.82,
      metalness: 0.05,
    });
    this.mats.push(mat);
    this.hairMatCache.set(hairInt, mat);
    return mat;
  }

  private getFaceMat(skinHex: string, opts: CharacterFaceOptions): THREE.MeshStandardMaterial {
    const key = `${skinHex}_${opts.moustache ?? 'none'}_${opts.sunglasses ? 1 : 0}_${opts.bindi ? 1 : 0}_${opts.ageLines ? 1 : 0}`;
    const existing = this.faceMatCache.get(key);
    if (existing) return existing;

    let map: THREE.CanvasTexture | null = null;
    if (typeof document !== 'undefined') {
      const canvas = generateCharacterFaceCanvas(skinHex, opts);
      map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      map.needsUpdate = true;
      this.textures.push(map);
    }

    const mat = new THREE.MeshStandardMaterial({
      color: map ? 0xffffff : parseHex(skinHex, 0xb87d52),
      map,
      roughness: 0.7,
      metalness: 0.01,
    });
    this.mats.push(mat);
    this.faceMatCache.set(key, mat);
    return mat;
  }

  private getPlateMat(seed: number, archetype: MadrasVehicleArchetype): THREE.MeshStandardMaterial {
    if (!this.createTnPlateTex) return this.licensePlateFallbackMat;
    // Bucket into 24 distinct plates so cars look diverse while keeping shared texture memory tiny
    const bucketSeed = Math.abs(seed) % 24;
    const { text, isCommercial } = formatMadrasPlate(bucketSeed + archetype.length * 13, archetype);
    const key = `${isCommercial ? 'C' : 'P'}_${text}`;
    const existing = this.plateMatCache.get(key);
    if (existing) return existing;
    const tex = this.createTnPlateTex(text, isCommercial);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.42,
      metalness: 0.16,
    });
    this.mats.push(mat);
    this.plateMatCache.set(key, mat);
    return mat;
  }

  /**
   * Builds a realistic sculpted 1987 Madras 3D vehicle aligned along local +X (front) and seated at y = 0.
   * Covers all 10 iconic Madras silhouettes + SWAT van & coastal speedboat, with clearcoat metallic paint,
   * translucent reflective glass, RHD interiors, TN 01 plates, turn indicators, and GLB-compatible hooks.
   */
  public createVehicle(kind: VehicleKind, castShadow: boolean, seed = 0): VehicleRig {
    const spec = VEHICLE_SPECS[kind];
    const archetype = resolveVehicleArchetype(kind, seed);
    const len = spec.length;
    const wid = spec.width;
    const halfL = len * 0.5;
    const halfW = wid * 0.5;

    const group = new THREE.Group();
    const bodyPivot = new THREE.Group();
    bodyPivot.name = 'body_pivot';
    group.add(bodyPivot);

    const proceduralRoot = new THREE.Group();
    proceduralRoot.name = 'procedural_vehicle_root';
    bodyPivot.add(proceduralRoot);

    // Deterministic period-authentic Madras paint color per archetype
    let paintHex = parseHex(spec.primaryColor, 0x4c707d);
    let accentHex = parseHex(spec.accentColor, 0xff9e3d);
    if (kind === 'rusty_sedan') {
      paintHex = MADRAS_CAR_PAINTS[hashSeed(seed, 53) % MADRAS_CAR_PAINTS.length] ?? paintHex;
    } else if (kind === 'taxi') {
      paintHex = 0x16191e; // classic black lower body
      accentHex = 0xefb824; // Madras yellow taxi roof & belt
    } else if (archetype === 'police_jeep') {
      paintHex = 0x2a3d4d; // TN Police dark navy/slate jeep
      accentHex = 0xb59b68; // khaki canvas top
    } else if (archetype === 'mtc_bus') {
      paintHex = 0xdad4c0; // classic Pallavan/MTC Madras cream upper
      accentHex = 0xa82e2b; // vermilion red lower bus livery
    } else if (archetype === 'tata_lorry') {
      paintHex = 0xb85224; // ochre-red Indian truck cab
      accentHex = 0xd49b2c; // decorated yellow/gold timber cargo body
    } else if (archetype === 'enfield_bullet') {
      paintHex = 0x16181c; // classic gloss black Enfield tank
      accentHex = 0xd4a43b; // hand-painted gold tank pinstripe
    } else if (archetype === 'chetak_scooter') {
      const chetakColors = [0x6e9aa8, 0xc7c2b0, 0x3b6e5c, 0xa84844];
      paintHex = chetakColors[hashSeed(seed, 61) % chetakColors.length] ?? 0x6e9aa8;
    } else if (archetype === 'contessa') {
      const contessaColors = [0x8c1f2e, 0x1e3c5a, 0xd4cec0, 0x224a42];
      paintHex = contessaColors[hashSeed(seed, 67) % contessaColors.length] ?? paintHex;
    }

    const baseColor = new THREE.Color(paintHex);
    const isWorn =
      kind === 'rusty_sedan' ||
      archetype === 'tata_lorry' ||
      archetype === 'auto_rickshaw' ||
      archetype === 'mtc_bus';
    const baseRoughness = isWorn ? 0.42 : kind === 'armoured_van' ? 0.38 : 0.22;
    const baseClearcoat = isWorn ? 0.8 : 0.96;
    const baseClearcoatRoughness = isWorn ? 0.24 : 0.09;

    const chassisMat = new THREE.MeshPhysicalMaterial({
      color: baseColor.clone(),
      roughness: baseRoughness,
      metalness: archetype === 'contessa' ? 0.62 : isWorn ? 0.34 : 0.48,
      clearcoat: baseClearcoat,
      clearcoatRoughness: baseClearcoatRoughness,
      normalMap: this.carFlakeNormalMap ?? null,
      normalScale: new THREE.Vector2(0.22, 0.22),
      roughnessMap: isWorn ? (this.carWearRoughnessMap ?? null) : null,
      envMapIntensity: 0.85,
    });
    patchCameraDitherFade(chassisMat);
    this.mats.push(chassisMat);

    const accentMat = new THREE.MeshPhysicalMaterial({
      color: accentHex,
      roughness: 0.28,
      metalness: 0.38,
      clearcoat: 0.85,
      clearcoatRoughness: 0.14,
      normalMap: this.carFlakeNormalMap ?? null,
      normalScale: new THREE.Vector2(0.18, 0.18),
    });
    patchCameraDitherFade(accentMat);
    this.mats.push(accentMat);

    const brakeLightMat = new THREE.MeshStandardMaterial({
      color: 0x701018,
      emissive: 0xff1e38,
      emissiveIntensity: 0.85,
      roughness: 0.16,
      metalness: 0.1,
    });
    const indicatorLeftMat = new THREE.MeshStandardMaterial({
      color: 0x6e4410,
      emissive: 0xff9d14,
      emissiveIntensity: 0.0,
      roughness: 0.2,
      metalness: 0.1,
    });
    const indicatorRightMat = new THREE.MeshStandardMaterial({
      color: 0x6e4410,
      emissive: 0xff9d14,
      emissiveIntensity: 0.0,
      roughness: 0.2,
      metalness: 0.1,
    });
    this.mats.push(brakeLightMat, indicatorLeftMat, indicatorRightMat);

    const plateMat = this.getPlateMat(seed, archetype);

    // Grounded soft contact shadow under axles (preserved on GLB replace)
    const shadowDisc = new THREE.Mesh(this.contactShadowGeo, this.contactShadowMat);
    shadowDisc.name = 'contact_shadow';
    shadowDisc.scale.set(len * 1.32, 1, wid * 1.44);
    shadowDisc.position.y = 0.28;
    group.add(shadowDisc);

    const wheels: THREE.Object3D[] = [];
    const frontWheelPivots: THREE.Group[] = [];
    const headlightCones: THREE.Mesh[] = [];
    const glassMeshes: THREE.Mesh[] = [];
    const lodDetailMeshes: THREE.Object3D[] = [];
    const shadowCasters: THREE.Mesh[] = [];
    let lightbarRed: THREE.Mesh | undefined;
    let lightbarBlue: THREE.Mesh | undefined;
    let sirenRedMat: THREE.MeshStandardMaterial | undefined;
    let sirenBlueMat: THREE.MeshStandardMaterial | undefined;
    let wakeMesh: THREE.Mesh | undefined;
    let leftDoorPivot: THREE.Group | undefined;
    let rightDoorPivot: THREE.Group | undefined;
    let steeringWheel: THREE.Object3D | undefined;

    const addWheel = (wx: number, wz: number, radiusScale = 1, isFront = false): void => {
      const wheelRadius = 5.6 * radiusScale;
      const wheelSide = wz > 0.5 ? 1 : wz < -0.5 ? -1 : 0;

      // 1. Steer pivot: handles ONLY horizontal Y steering yaw & vertical ground contact offset
      const steerPivot = new THREE.Group();
      steerPivot.position.set(wx, wheelRadius, wz);
      steerPivot.userData.wheelSide = wheelSide;
      steerPivot.userData.baseY = wheelRadius;
      steerPivot.userData.wheelRadius = wheelRadius;
      group.add(steerPivot);
      if (isFront) frontWheelPivots.push(steerPivot);

      // 2. Spin pivot: identity X/Y rotation so rotation.z rolls PURELY around the horizontal Z axle!
      const spinPivot = new THREE.Group();
      spinPivot.userData.wheelRadius = wheelRadius;
      spinPivot.userData.isFront = isFront;
      spinPivot.userData.wheelSide = wheelSide;
      steerPivot.add(spinPivot);

      // 3. Static tyre & rim cylinder oriented along the horizontal Z axle (rotation.x = PI/2)
      const wheel = new THREE.Mesh(this.wheelGeo, this.tireMat);
      wheel.rotation.x = Math.PI / 2;
      wheel.scale.set(radiusScale, 1, radiusScale);
      wheel.castShadow = castShadow;
      wheel.receiveShadow = true;
      if (castShadow) shadowCasters.push(wheel);

      const rim = new THREE.Mesh(this.rimOuterGeo, this.rimMat);
      const hub = new THREE.Mesh(this.rimHubGeo, this.darkTrimMat);
      // Crossed alloy/steel wheel spokes so tire rotation is visibly crisp at all speeds
      const spokeGeo = new THREE.BoxGeometry(7.2, 4.55, 0.75);
      this.geos.push(spokeGeo);
      const spokeA = new THREE.Mesh(spokeGeo, this.chromeMat);
      const spokeB = new THREE.Mesh(spokeGeo, this.chromeMat);
      spokeB.rotation.y = Math.PI / 2;
      lodDetailMeshes.push(hub, spokeA, spokeB);
      wheel.add(rim, hub, spokeA, spokeB);
      spinPivot.add(wheel);
      wheels.push(spinPivot);
    };

    const addBodyPart = (
      geo: THREE.BufferGeometry,
      px: number,
      py: number,
      pz: number,
      mat: THREE.Material,
      rotX = 0,
      rotY = 0,
      rotZ = 0,
      parent: THREE.Object3D = proceduralRoot,
      isLodDetail = false
    ): THREE.Mesh => {
      this.geos.push(geo);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(px, py, pz);
      mesh.rotation.set(rotX, rotY, rotZ);
      mesh.castShadow = castShadow && mat !== this.glassMat;
      mesh.receiveShadow = true;
      if (mesh.castShadow) {
        shadowCasters.push(mesh);
      }
      if (mat === this.glassMat) {
        mesh.renderOrder = 2;
        glassMeshes.push(mesh);
      }
      if (isLodDetail) {
        lodDetailMeshes.push(mesh);
      }
      parent.add(mesh);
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
      rotZ = 0,
      parent: THREE.Object3D = proceduralRoot,
      isLodDetail = false
    ): THREE.Mesh =>
      addBodyPart(
        new THREE.BoxGeometry(sx, sy, sz),
        px,
        py,
        pz,
        mat,
        0,
        0,
        rotZ,
        parent,
        isLodDetail
      );

    // Helper: adds realistic interior tub + seats + rotatable RHD steering wheel (LOD0 detail)
    const addCabinInterior = (cx: number, floorY: number, cabinLen: number, cabinWid: number) => {
      addBox(cabinLen * 0.24, 3.8, cabinWid * 0.86, cx + cabinLen * 0.36, floorY + 2.2, 0, this.interiorMat, 0, proceduralRoot, true);
      // Front bucket seats (RHD driver on +Z side in local +X forward coords) + headrests
      addBox(4.8, 5.8, cabinWid * 0.36, cx + cabinLen * 0.04, floorY + 3.2, -cabinWid * 0.24, this.seatFabricMat, 0, proceduralRoot, true);
      addBox(4.8, 5.8, cabinWid * 0.36, cx + cabinLen * 0.04, floorY + 3.2, cabinWid * 0.24, this.seatFabricMat, 0, proceduralRoot, true);
      addBox(2.2, 2.2, cabinWid * 0.22, cx - cabinLen * 0.01, floorY + 7.0, -cabinWid * 0.24, this.seatFabricMat, 0, proceduralRoot, true);
      addBox(2.2, 2.2, cabinWid * 0.22, cx - cabinLen * 0.01, floorY + 7.0, cabinWid * 0.24, this.seatFabricMat, 0, proceduralRoot, true);
      // Rear bench
      addBox(5.0, 5.4, cabinWid * 0.84, cx - cabinLen * 0.34, floorY + 3.0, 0, this.seatFabricMat, 0, proceduralRoot, true);
      // Rotatable RHD Steering wheel + spokes mounted on steering column pivot
      const wheelPivot = new THREE.Group();
      wheelPivot.position.set(cx + cabinLen * 0.22, floorY + 3.8, cabinWid * 0.24);
      wheelPivot.rotation.set(0, Math.PI / 2, -0.25);
      proceduralRoot.add(wheelPivot);
      addBodyPart(new THREE.TorusGeometry(1.9, 0.32, 6, 14), 0, 0, 0, this.darkTrimMat, 0, 0, 0, wheelPivot, true);
      addBox(3.4, 0.42, 0.42, 0, 0, 0, this.chromeMat, 0, wheelPivot, true);
      addBox(0.42, 1.8, 0.42, 0, -0.8, 0, this.chromeMat, 0, wheelPivot, true);
      steeringWheel = wheelPivot;
      lodDetailMeshes.push(wheelPivot);
    };

    // Helper: adds wheel arch flares, articulated swinging side doors, A/B pillars, wipers, mirrors & TN 01 plates
    const addCarExteriorDetails = (
      wheelX: number,
      wheelZ: number,
      beltY: number,
      headY: number,
      tailY: number,
      isHatch = false,
      archScale = 1.0
    ) => {
      // Sculpted wheel arch fenders scaled cleanly to match actual tyre radius (LOD0 detail)
      for (const wx of [wheelX, -wheelX]) {
        for (const side of [-1, 1]) {
          const arch = new THREE.Mesh(this.wheelArchGeo, this.darkTrimMat);
          arch.scale.set(archScale, archScale, 1);
          arch.position.set(wx, 5.6 * archScale, side * Math.max(halfW * 0.94, wheelZ));
          proceduralRoot.add(arch);
          lodDetailMeshes.push(arch);
        }
      }
      // Articulated front door panels pivoted at front hinge (swing smoothly open on enter/exit!)
      const doorX = isHatch ? halfL * 0.04 : halfL * 0.08;
      const rearDoorX = -halfL * 0.28;
      const doorLen = isHatch ? len * 0.34 : len * 0.28;
      for (const side of [-1, 1]) {
        const sz = side * (halfW * 0.96);
        const hingePivot = new THREE.Group();
        hingePivot.name = side < 0 ? 'door_FL' : 'door_FR';
        hingePivot.position.set(doorX + doorLen * 0.45, beltY - 1.0, sz);
        proceduralRoot.add(hingePivot);
        // Sculpted door skin, rub strip, and chrome handle
        addBox(doorLen, 6.8, 0.72, -doorLen * 0.5, 0, side * 0.12, chassisMat, 0, hingePivot, true);
        addBox(doorLen * 0.94, 0.85, 0.82, -doorLen * 0.5, -0.8, side * 0.18, this.darkTrimMat, 0, hingePivot, true);
        addBox(2.4, 0.7, 0.75, -doorLen * 0.82, 1.7, side * 0.32, this.chromeMat, 0, hingePivot, true);
        // Side mirror mounted on front door corner
        addBox(2.1, 1.8, 2.9, -2.2, 3.2, side * 1.4, this.darkTrimMat, 0, hingePivot, true);
        if (side < 0) leftDoorPivot = hingePivot;
        else rightDoorPivot = hingePivot;

        // Rear door seam & handle on 4-door sedans + crisp B-pillar post
        if (!isHatch) {
          addBox(0.55, 7.6, 0.4, rearDoorX, beltY - 1.2, sz, this.darkTrimMat, 0, proceduralRoot, true);
          addBox(2.4, 0.7, 0.7, rearDoorX + 2.2, beltY + 0.8, sz + side * 0.2, this.chromeMat, 0, proceduralRoot, true);
        }
        addBox(1.2, 6.4, 0.9, -halfL * 0.12, beltY + 5.2, side * (halfW * 0.88), this.darkTrimMat, 0, proceduralRoot, true);
      }
      // Twin windshield wiper blades on cowl
      addBox(0.55, 0.45, wid * 0.32, halfL * 0.35, beltY + 2.5, -halfW * 0.22, this.darkTrimMat, 0.22, proceduralRoot, true);
      addBox(0.55, 0.45, wid * 0.32, halfL * 0.35, beltY + 2.5, halfW * 0.24, this.darkTrimMat, 0.22, proceduralRoot, true);
      // Twin headlamps + brake lights + separate left & right amber turn indicators
      addBox(2.0, 2.8, 4.6, halfL * 0.96, headY, halfW * 0.62, this.headlightMat);
      addBox(2.0, 2.8, 4.6, halfL * 0.96, headY, -halfW * 0.62, this.headlightMat);
      addBox(2.0, 2.4, 5.0, -halfL * 0.96, tailY, halfW * 0.6, brakeLightMat);
      addBox(2.0, 2.4, 5.0, -halfL * 0.96, tailY, -halfW * 0.6, brakeLightMat);
      // Left (-Z) and Right (+Z) amber indicators front & rear
      addBox(1.8, 1.7, 2.2, halfL * 0.96, headY - 2.1, -halfW * 0.8, indicatorLeftMat, 0, proceduralRoot, true);
      addBox(1.8, 1.7, 2.2, -halfL * 0.96, tailY, -halfW * 0.84, indicatorLeftMat, 0, proceduralRoot, true);
      addBox(1.8, 1.7, 2.2, halfL * 0.96, headY - 2.1, halfW * 0.8, indicatorRightMat, 0, proceduralRoot, true);
      addBox(1.8, 1.7, 2.2, -halfL * 0.96, tailY, halfW * 0.84, indicatorRightMat, 0, proceduralRoot, true);
      // Front & rear TN 01 license plates (LOD0 detail)
      addBox(0.8, 2.5, 7.6, halfL * 0.99, headY - 3.6, 0, plateMat, 0, proceduralRoot, true);
      addBox(0.8, 2.5, 7.6, -halfL * 0.99, tailY - 2.6, 0, plateMat, 0, proceduralRoot, true);
    };

    if (archetype === 'speedboat') {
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
      addBox(len * 0.44, 1.4, wid * 0.66, halfL * 0.34, 11.4, 0, this.teakMat);
      addBox(len * 0.82, 2.0, wid * 0.91, -1, 8.6, 0, accentMat);
      addBox(len * 0.44, 4.2, wid * 0.68, -halfL * 0.26, 10.2, 0, this.interiorMat);
      addBox(7.5, 5.5, 7.5, -halfL * 0.16, 12.2, -wid * 0.18, this.leatherMat);
      addBox(7.5, 5.5, 7.5, -halfL * 0.16, 12.2, wid * 0.18, this.leatherMat);
      addBox(10, 6.2, wid * 0.74, halfL * 0.08, 13.8, 0, this.glassMat, -0.35);
      addBox(len * 0.36, 0.9, 0.9, halfL * 0.4, 12.6, wid * 0.35, this.chromeMat);
      addBox(len * 0.36, 0.9, 0.9, halfL * 0.4, 12.6, -wid * 0.35, this.chromeMat);
      addBox(8.5, 11.5, 7.2, -halfL * 0.98, 10.8, 0, this.darkTrimMat);
      addBox(6.5, 3.0, 7.5, -halfL * 0.98, 15.2, 0, accentMat);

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
      wakeMesh.name = 'boat_wake';
      wakeMesh.position.set(-halfL * 1.48, 0.6, 0);
      group.add(wakeMesh);
    } else if (archetype === 'chetak_scooter') {
      // 1987 Bajaj Chetak Scooter: rounded legshield apron, teardrop engine cowls, round headlamp
      addWheel(len * 0.35, 0, 0.68, true);
      addWheel(-len * 0.35, 0, 0.68, false);
      const frameGeo = buildExtrudedProfile(
        [
          [-halfL * 0.86, 6.2],
          [halfL * 0.4, 5.0],
          [halfL * 0.6, 17.8],
          [halfL * 0.32, 18.2],
          [halfL * 0.14, 7.8],
          [-halfL * 0.24, 11.6],
          [-halfL * 0.9, 11.2],
        ],
        wid * 0.5,
        0.95
      );
      addBodyPart(frameGeo, 0, 0, 0, chassisMat);
      // Iconic bulbous rounded side cowls
      const cowlGeo = new THREE.SphereGeometry(5.6, 12, 8);
      cowlGeo.scale(1.35, 0.68, 0.92);
      addBodyPart(cowlGeo, -halfL * 0.44, 9.2, 0, chassisMat);
      // Stepped leather seat + chrome pillion grab rail
      addBox(len * 0.44, 3.2, wid * 0.56, -halfL * 0.3, 13.4, 0, this.leatherMat);
      addBox(2.4, 2.0, wid * 0.98, halfL * 0.44, 19.0, 0, this.chromeMat);
      addBodyPart(new THREE.CylinderGeometry(2.2, 2.2, 2.2, 12), halfL * 0.54, 18.2, 0, this.headlightMat, 0, 0, Math.PI / 2);
      addBox(1.8, 2.4, 3.2, -halfL * 0.9, 11.0, 0, brakeLightMat);
      addBox(1.2, 1.4, 1.6, -halfL * 0.88, 11.0, -3.2, indicatorLeftMat);
      addBox(1.2, 1.4, 1.6, -halfL * 0.88, 11.0, 3.2, indicatorRightMat);
      addBox(0.7, 2.0, 5.2, -halfL * 0.93, 8.2, 0, plateMat);
      addBox(8.2, 1.3, 1.3, -halfL * 0.56, 5.2, wid * 0.32, this.exhaustMat);
    } else if (archetype === 'enfield_bullet') {
      // 1987 Royal Enfield Bullet 350: teardrop black-and-gold tank, exposed chrome engine, twin shocks, long peashooter exhaust
      addWheel(len * 0.38, 0, 0.84, true);
      addWheel(-len * 0.36, 0, 0.84, false);
      // Tubular frame & exposed finned chrome engine block
      addBox(len * 0.48, 5.2, wid * 0.36, -halfL * 0.04, 8.8, 0, this.darkTrimMat);
      addBodyPart(new THREE.CylinderGeometry(2.4, 2.4, 5.8, 10), halfL * 0.02, 10.6, 0, this.chromeMat);
      // Iconic teardrop fuel tank + gold pinstripe
      const tankGeo = new THREE.SphereGeometry(4.4, 12, 8);
      tankGeo.scale(1.65, 0.72, 0.72);
      addBodyPart(tankGeo, halfL * 0.16, 15.6, 0, chassisMat);
      addBox(len * 0.28, 0.7, wid * 0.42, halfL * 0.16, 15.8, 0, accentMat);
      // Front telescopic forks + handlebars + round chrome casquette headlamp
      addBox(1.8, 12.2, 1.2, halfL * 0.42, 13.0, 2.2, this.chromeMat, 0.28);
      addBox(1.8, 12.2, 1.2, halfL * 0.42, 13.0, -2.2, this.chromeMat, 0.28);
      addBox(2.2, 1.8, wid * 1.15, halfL * 0.36, 19.6, 0, this.chromeMat);
      addBodyPart(new THREE.CylinderGeometry(2.4, 2.1, 3.0, 12), halfL * 0.56, 17.6, 0, this.chromeMat, 0, 0, Math.PI / 2);
      addBodyPart(new THREE.CylinderGeometry(2.0, 2.0, 0.8, 12), halfL * 0.64, 17.6, 0, this.headlightMat, 0, 0, Math.PI / 2);
      // Long leather saddle + arched fenders + twin chrome peashooter exhaust
      addBox(len * 0.46, 2.8, wid * 0.44, -halfL * 0.26, 14.0, 0, this.leatherMat);
      addBox(len * 0.54, 1.6, 1.6, -halfL * 0.38, 6.2, wid * 0.3, this.chromeMat);
      addBox(1.8, 2.4, 2.8, -halfL * 0.88, 12.0, 0, brakeLightMat);
      addBox(1.2, 1.4, 1.4, -halfL * 0.86, 12.0, -2.8, indicatorLeftMat);
      addBox(1.2, 1.4, 1.4, -halfL * 0.86, 12.0, 2.8, indicatorRightMat);
      addBox(0.7, 2.0, 5.2, -halfL * 0.9, 9.2, 0, plateMat);
    } else if (archetype === 'auto_rickshaw') {
      // Iconic 1987 Madras Bajaj RE 3-Wheeler Auto-Rickshaw
      addWheel(len * 0.38, 0, 0.76, true);
      addWheel(-len * 0.3, halfW * 0.9, 0.76, false);
      addWheel(-len * 0.3, -halfW * 0.9, 0.76, false);

      const tubGeo = buildExtrudedProfile(
        [
          [-halfL * 0.9, 5.8],
          [halfL * 0.78, 5.8],
          [halfL * 0.96, 13.8],
          [halfL * 0.56, 22.0],
          [halfL * 0.36, 22.0],
          [halfL * 0.26, 14.5],
          [-halfL * 0.9, 14.5],
        ],
        wid * 0.9,
        1.0
      );
      addBodyPart(tubGeo, 0, 0, 0, chassisMat);
      addBox(len * 0.92, 3.6, wid * 0.95, -0.5, 13.2, 0, accentMat);
      // Curved dark canvas soft canopy roof
      const roofGeo = buildExtrudedProfile(
        [
          [-halfL * 0.88, 24.4],
          [halfL * 0.5, 24.4],
          [halfL * 0.38, 27.6],
          [-halfL * 0.78, 27.8],
        ],
        wid * 0.92,
        0.9
      );
      addBodyPart(roofGeo, 0, 0, 0, this.canvasCanopyMat);
      // Translucent windshield + driver & passenger bench + fare meter
      addBox(1.8, 8.2, wid * 0.7, halfL * 0.49, 20.6, 0, this.glassMat, -0.22);
      addBox(1.4, 10.6, 1.4, -halfL * 0.82, 19.6, halfW * 0.8, this.chromeMat);
      addBox(1.4, 10.6, 1.4, -halfL * 0.82, 19.6, -halfW * 0.8, this.chromeMat);
      addBox(8.5, 5.0, wid * 0.78, -halfL * 0.46, 13.2, 0, this.seatFabricMat);
      // Center headlamp + indicators + rear lights + spare tire + yellow commercial TN 01 plate
      addBodyPart(new THREE.CylinderGeometry(2.5, 2.5, 2.2, 12), halfL * 0.95, 11.4, 0, this.headlightMat, 0, 0, Math.PI / 2);
      addBox(1.6, 1.8, 2.2, halfL * 0.9, 11.6, -halfW * 0.72, indicatorLeftMat);
      addBox(1.6, 1.8, 2.2, halfL * 0.9, 11.6, halfW * 0.72, indicatorRightMat);
      addBox(1.8, 2.6, 3.4, -halfL * 0.9, 10.8, halfW * 0.66, brakeLightMat);
      addBox(1.8, 2.6, 3.4, -halfL * 0.9, 10.8, -halfW * 0.66, brakeLightMat);
      addBox(1.6, 1.8, 2.0, -halfL * 0.9, 10.8, -halfW * 0.86, indicatorLeftMat);
      addBox(1.6, 1.8, 2.0, -halfL * 0.9, 10.8, halfW * 0.86, indicatorRightMat);
      addBodyPart(new THREE.CylinderGeometry(4.0, 4.0, 2.4, 14), -halfL * 0.94, 11.2, 0, this.tireMat, 0, 0, Math.PI / 2);
      addBox(0.8, 2.3, 6.8, -halfL * 0.94, 7.6, 0, plateMat);
    } else {
      // Four-wheel 1987 Madras vehicles
      const isHeavy = archetype === 'tata_lorry' || archetype === 'mtc_bus' || archetype === 'swat_van';
      const wheelX = archetype === 'maruti800' ? len * 0.33 : len * 0.31;
      const wheelZ = halfW * 0.92;
      const wheelScale = isHeavy ? 1.14 : archetype === 'maruti800' ? 0.86 : archetype === 'police_jeep' ? 1.06 : 0.95;

      addWheel(wheelX, wheelZ, wheelScale, true);
      addWheel(wheelX, -wheelZ, wheelScale, true);
      addWheel(-wheelX, wheelZ, wheelScale, false);
      addWheel(-wheelX, -wheelZ, wheelScale, false);

      if (archetype === 'tata_lorry') {
        // 1987 Tata 1210 Indian Lorry: iconic curved long bonnet + decorated forehead + slatted timber cargo bed
        const cabGeo = buildExtrudedProfile(
          [
            [halfL * 0.14, 6.4],
            [halfL * 0.96, 6.4],
            [halfL * 0.98, 16.5],
            [halfL * 0.64, 18.2],
            [halfL * 0.56, 27.6],
            [halfL * 0.16, 28.0],
          ],
          wid * 0.88,
          1.1
        );
        addBodyPart(cabGeo, 0, 0, 0, chassisMat);
        // Painted roof forehead crown ("GOODS CARRIER")
        addBox(len * 0.18, 3.2, wid * 0.92, halfL * 0.44, 29.0, 0, accentMat);
        // Split cab windshield + interior driver silhouette
        addBox(2.4, 7.6, wid * 0.78, halfL * 0.6, 22.8, 0, this.glassMat, -0.14);
        addBox(len * 0.2, 7.2, wid * 0.91, halfL * 0.36, 22.8, 0, this.glassMat);
        addCabinInterior(halfL * 0.36, 15.8, len * 0.24, wid * 0.74);
        // High wooden-slatted Indian lorry cargo body + tarpaulin hoops
        addBox(len * 0.64, 24.5, wid * 0.98, -halfL * 0.31, 19.6, 0, accentMat);
        addBox(len * 0.66, 2.4, wid * 1.01, -halfL * 0.31, 31.4, 0, chassisMat);
        addBox(len * 0.66, 2.8, wid * 1.01, -halfL * 0.31, 9.2, 0, this.darkTrimMat);
        // Vertical chrome exhaust stack + slatted front grille + steel bumpers
        addBodyPart(new THREE.CylinderGeometry(1.0, 1.0, 21, 8), halfL * 0.12, 22, halfW * 0.94, this.exhaustMat);
        addBox(2.4, 6.8, wid * 0.64, halfL * 0.97, 12.2, 0, this.darkTrimMat);
        addBox(3.4, 3.8, wid * 1.02, halfL * 0.99, 7.4, 0, this.chromeMat);
        addBox(3.2, 3.8, wid * 1.02, -halfL * 0.97, 7.4, 0, this.chromeMat);
        addCarExteriorDetails(wheelX, wheelZ, 15.8, 11.4, 11.4, true, wheelScale);
      } else if (archetype === 'mtc_bus') {
        // 1987 Madras Pallavan / MTC City Bus: iconic cream-and-vermilion full-body transit bus
        const busGeo = buildExtrudedProfile(
          [
            [-halfL * 0.97, 6.2],
            [halfL * 0.95, 6.2],
            [halfL * 0.97, 17.5],
            [halfL * 0.88, 29.4],
            [-halfL * 0.94, 29.4],
          ],
          wid * 0.96,
          1.15
        );
        addBodyPart(busGeo, 0, 0, 0, chassisMat);
        // Vermilion lower livery skirt & roof stripe
        addBox(len * 0.97, 9.2, wid * 0.98, 0, 11.4, 0, accentMat);
        addBox(len * 0.94, 1.8, wid * 0.98, 0, 28.4, 0, accentMat);
        // Panoramic split windshield + side passenger window band + interior seat rows
        addBox(2.4, 9.4, wid * 0.84, halfL * 0.93, 22.8, 0, this.glassMat, -0.1);
        addBox(len * 0.84, 8.6, wid * 0.97, -halfL * 0.04, 22.8, 0, this.glassMat);
        for (let sx = -halfL * 0.68; sx <= halfL * 0.56; sx += len * 0.24) {
          addBox(4.2, 4.8, wid * 0.34, sx, 19.6, -halfW * 0.44, this.seatFabricMat);
          addBox(4.2, 4.8, wid * 0.34, sx, 19.6, halfW * 0.44, this.seatFabricMat);
        }
        // Illuminated destination board above windshield
        const destMat = new THREE.MeshStandardMaterial({
          color: 0xffe4a0,
          emissive: 0xffb84d,
          emissiveIntensity: 1.4,
          roughness: 0.3,
        });
        this.mats.push(destMat);
        addBox(1.8, 2.6, wid * 0.52, halfL * 0.91, 28.1, 0, destMat);
        // Steel bumpers & front grille
        addBox(2.4, 5.2, wid * 0.58, halfL * 0.97, 11.0, 0, this.darkTrimMat);
        addBox(3.4, 3.2, wid * 1.02, halfL * 0.99, 7.2, 0, this.chromeMat);
        addBox(3.2, 3.2, wid * 1.02, -halfL * 0.98, 7.2, 0, this.chromeMat);
        addCarExteriorDetails(wheelX, wheelZ, 16.8, 11.4, 11.6, true, wheelScale);
      } else if (archetype === 'swat_van') {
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
        addBox(2.8, 6.8, wid * 0.78, halfL * 0.54, 22.2, 0, this.glassMat, -0.34);
        addBox(len * 0.88, 2.8, wid * 0.98, 0, 14.5, 0, this.darkTrimMat);
        addBox(4.0, 8.0, wid * 0.7, halfL * 0.98, 11.2, 0, this.darkTrimMat);
        addBodyPart(new THREE.CylinderGeometry(6.2, 6.6, 3.2, 10), -4, 29.2, 0, this.darkTrimMat);
        addCarExteriorDetails(wheelX, wheelZ, 15.4, 11.4, 11.4, true, wheelScale);
      } else if (archetype === 'police_jeep') {
        // 1987 Tamil Nadu Police Mahindra CJ-3B / MM540 Open-Side Jeep
        const jeepGeo = buildExtrudedProfile(
          [
            [-halfL * 0.94, 6.6],
            [halfL * 0.94, 6.6],
            [halfL * 0.96, 15.8],
            [halfL * 0.34, 16.0],
            [halfL * 0.24, 14.6],
            [-halfL * 0.94, 14.6],
          ],
          wid * 0.88,
          0.95
        );
        addBodyPart(jeepGeo, 0, 0, 0, chassisMat);
        // Upright windshield frame + glass + khaki canvas soft top & roll bars
        addBox(2.0, 9.2, wid * 0.86, halfL * 0.28, 20.0, 0, chassisMat, -0.14);
        addBox(2.2, 7.6, wid * 0.76, halfL * 0.29, 20.0, 0, this.glassMat, -0.14);
        const canvasTopGeo = buildExtrudedProfile(
          [
            [-halfL * 0.9, 24.4],
            [halfL * 0.24, 24.4],
            [halfL * 0.16, 26.2],
            [-halfL * 0.86, 26.2],
          ],
          wid * 0.88,
          0.7
        );
        addBodyPart(canvasTopGeo, 0, 0, 0, accentMat);
        addBox(1.4, 10.2, 1.4, -halfL * 0.84, 19.6, halfW * 0.8, this.darkTrimMat);
        addBox(1.4, 10.2, 1.4, -halfL * 0.84, 19.6, -halfW * 0.8, this.darkTrimMat);
        addCabinInterior(-halfL * 0.18, 12.2, len * 0.56, wid * 0.76);
        // Classic 7-slot vertical Jeep front grille + spare wheel on tailgate + push bar
        addBox(2.0, 6.6, wid * 0.56, halfL * 0.96, 12.0, 0, this.darkTrimMat);
        for (let gz = -halfW * 0.42; gz <= halfW * 0.42; gz += halfW * 0.14) {
          addBox(2.4, 5.4, 0.7, halfL * 0.97, 12.0, gz, this.chromeMat);
        }
        addBox(3.4, 3.4, wid * 0.98, halfL * 0.99, 8.2, 0, this.darkTrimMat);
        addBodyPart(new THREE.CylinderGeometry(5.0, 5.0, 2.8, 14), -halfL * 0.98, 13.8, 0, this.tireMat, 0, 0, Math.PI / 2);
        addCarExteriorDetails(wheelX, wheelZ, 14.0, 12.2, 11.4, true, wheelScale);
      } else if (archetype === 'contessa') {
        // 1987 Hindustan Contessa Classic: long sculpted hood, sharp beltline, fastback C-pillar, quad headlamps
        const contessaGeo = buildExtrudedProfile(
          [
            [-halfL * 0.96, 5.4],
            [halfL * 0.96, 5.2],
            [halfL * 0.98, 11.8],
            [halfL * 0.44, 13.4],
            [halfL * 0.1, 20.6],
            [-halfL * 0.46, 20.6],
            [-halfL * 0.76, 14.2],
            [-halfL * 0.96, 13.6],
          ],
          wid * 0.94,
          1.25
        );
        addBodyPart(contessaGeo, 0, 0, 0, chassisMat);
        addCabinInterior(-halfL * 0.18, 12.4, len * 0.48, wid * 0.76);
        addBox(len * 0.22, 1.4, wid * 0.8, halfL * 0.28, 17.2, 0, this.glassMat, -0.58);
        addBox(len * 0.22, 1.4, wid * 0.78, -halfL * 0.62, 17.4, 0, this.glassMat, 0.52);
        addBox(len * 0.44, 5.8, wid * 0.87, -halfL * 0.16, 17.2, 0, this.glassMat);
        // Contessa chrome slatted grille + chin lip + subtle rear deck spoiler + twin chrome exhaust
        addBox(2.2, 4.0, wid * 0.66, halfL * 0.97, 9.6, 0, this.darkTrimMat);
        addBox(2.5, 0.8, wid * 0.68, halfL * 0.98, 10.6, 0, this.chromeMat);
        addBox(3.4, 2.8, wid * 1.0, halfL * 0.99, 6.6, 0, this.chromeMat);
        addBox(3.2, 2.8, wid * 1.0, -halfL * 0.98, 6.6, 0, this.chromeMat);
        addBox(4.8, 1.4, wid * 0.92, -halfL * 0.88, 15.0, 0, chassisMat, 0.1);
        for (const ez of [-halfW * 0.42, halfW * 0.42]) {
          addBodyPart(new THREE.CylinderGeometry(0.9, 0.9, 4.0, 8), -halfL * 0.98, 5.8, ez, this.exhaustMat, 0, 0, Math.PI / 2);
        }
        addCarExteriorDetails(wheelX, wheelZ, 12.6, 10.2, 11.4, false, wheelScale);
      } else if (archetype === 'maruti800') {
        // 1987 Maruti 800 SS80 / SB308: compact Japanese-Indian 5-door hatchback with sloped tailgate
        const hatchGeo = buildExtrudedProfile(
          [
            [-halfL * 0.92, 5.2],
            [halfL * 0.92, 5.2],
            [halfL * 0.94, 12.2],
            [halfL * 0.44, 13.6],
            [halfL * 0.18, 21.8],
            [-halfL * 0.66, 21.8],
            [-halfL * 0.92, 13.8],
          ],
          wid * 0.86,
          1.05
        );
        addBodyPart(hatchGeo, 0, 0, 0, chassisMat);
        addCabinInterior(-halfL * 0.18, 12.2, len * 0.5, wid * 0.7);
        addBox(len * 0.19, 1.4, wid * 0.74, halfL * 0.31, 17.8, 0, this.glassMat, -0.66);
        addBox(len * 0.18, 1.4, wid * 0.74, -halfL * 0.78, 17.8, 0, this.glassMat, 0.64);
        addBox(len * 0.56, 6.2, wid * 0.8, -halfL * 0.22, 17.8, 0, this.glassMat);
        // Black molded bumpers + simple black slatted Suzuki grille
        addBox(2.0, 3.8, wid * 0.56, halfL * 0.93, 9.6, 0, this.darkTrimMat);
        addBox(3.4, 3.0, wid * 0.92, halfL * 0.95, 6.6, 0, this.darkTrimMat);
        addBox(3.2, 3.0, wid * 0.92, -halfL * 0.94, 6.6, 0, this.darkTrimMat);
        addCarExteriorDetails(wheelX, wheelZ, 12.8, 10.2, 10.8, true, wheelScale);
      } else if (archetype === 'padmini') {
        // 1987 Premier Padmini (Fiat 1100D): crisp Italian three-box sedan with horizontal chrome trim
        const padminiGeo = buildExtrudedProfile(
          [
            [-halfL * 0.95, 5.6],
            [halfL * 0.95, 5.6],
            [halfL * 0.97, 13.4],
            [halfL * 0.42, 14.0],
            [halfL * 0.18, 22.0],
            [-halfL * 0.48, 22.0],
            [-halfL * 0.68, 14.2],
            [-halfL * 0.96, 13.8],
          ],
          wid * 0.9,
          1.05
        );
        addBodyPart(padminiGeo, 0, 0, 0, chassisMat);
        addCabinInterior(-halfL * 0.14, 12.8, len * 0.46, wid * 0.74);
        addBox(len * 0.18, 1.4, wid * 0.78, halfL * 0.3, 18.2, 0, this.glassMat, -0.72);
        addBox(len * 0.16, 1.4, wid * 0.78, -halfL * 0.58, 18.2, 0, this.glassMat, 0.7);
        addBox(len * 0.46, 6.0, wid * 0.84, -halfL * 0.15, 18.2, 0, this.glassMat);
        // Classic Fiat chrome side spear + trapezoidal grille + slim chrome bumpers
        addBox(len * 0.9, 1.0, wid * 0.93, 0, 11.4, 0, this.chromeMat);
        addBox(2.2, 4.2, wid * 0.54, halfL * 0.96, 10.4, 0, this.darkTrimMat);
        addBox(2.6, 0.9, wid * 0.56, halfL * 0.97, 10.4, 0, this.chromeMat);
        addBox(3.4, 2.8, wid * 0.98, halfL * 0.98, 7.0, 0, this.chromeMat);
        addBox(3.2, 2.8, wid * 0.98, -halfL * 0.97, 7.0, 0, this.chromeMat);
        addBodyPart(new THREE.CylinderGeometry(0.85, 0.85, 4.0, 8), -halfL * 0.98, 5.8, -halfW * 0.5, this.exhaustMat, 0, 0, Math.PI / 2);
        addCarExteriorDetails(wheelX, wheelZ, 13.2, 11.0, 11.4, false, wheelScale);
      } else {
        // 1987 Hindustan Ambassador Mark IV: iconic bulbous rounded bonnet, curved rear haunches, round headlamps & overriders
        const ambGeo = buildExtrudedProfile(
          [
            [-halfL * 0.96, 5.6],
            [halfL * 0.96, 5.6],
            [halfL * 0.98, 13.2],
            [halfL * 0.76, 15.6], // signature curved Ambassador hood dome
            [halfL * 0.4, 15.2],
            [halfL * 0.12, 23.2], // high rounded Morris Oxford roof
            [-halfL * 0.44, 23.0],
            [-halfL * 0.74, 15.8], // rounded fast-sloping boot
            [-halfL * 0.97, 13.8],
          ],
          wid * 0.94,
          1.45
        );
        addBodyPart(ambGeo, 0, 0, 0, chassisMat);
        addCabinInterior(-halfL * 0.14, 13.2, len * 0.46, wid * 0.76);
        addBox(len * 0.2, 1.5, wid * 0.8, halfL * 0.28, 19.2, 0, this.glassMat, -0.68);
        addBox(len * 0.2, 1.5, wid * 0.8, -halfL * 0.58, 19.4, 0, this.glassMat, 0.65);
        addBox(len * 0.46, 6.2, wid * 0.87, -halfL * 0.15, 19.2, 0, this.glassMat);
        // Classic Ambassador chrome grille + vertical bumper overriders + round headlamp bezels
        addBox(2.2, 4.8, wid * 0.54, halfL * 0.97, 10.6, 0, this.darkTrimMat);
        addBox(2.7, 1.1, wid * 0.58, halfL * 0.98, 11.8, 0, this.chromeMat);
        addBox(2.7, 0.9, wid * 0.56, halfL * 0.98, 9.8, 0, this.chromeMat);
        addBox(3.4, 3.2, wid * 1.0, halfL * 0.98, 7.2, 0, this.chromeMat);
        addBox(3.2, 3.2, wid * 1.0, -halfL * 0.98, 7.2, 0, this.chromeMat);
        addBox(1.8, 4.6, 1.6, halfL * 1.01, 7.8, halfW * 0.45, this.chromeMat);
        addBox(1.8, 4.6, 1.6, halfL * 1.01, 7.8, -halfW * 0.45, this.chromeMat);
        addBox(len * 0.9, 1.4, wid * 0.97, 0, 11.4, 0, accentMat);
        addBodyPart(new THREE.TorusGeometry(2.3, 0.48, 6, 12), halfL * 0.98, 11.4, halfW * 0.62, this.chromeMat, 0, Math.PI / 2, 0);
        addBodyPart(new THREE.TorusGeometry(2.3, 0.48, 6, 12), halfL * 0.98, 11.4, -halfW * 0.62, this.chromeMat, 0, Math.PI / 2, 0);
        addBodyPart(new THREE.CylinderGeometry(0.95, 0.95, 4.2, 8), -halfL * 0.98, 6.0, -halfW * 0.52, this.exhaustMat, 0, 0, Math.PI / 2);
        addCarExteriorDetails(wheelX, wheelZ, 13.6, 11.4, 11.8, false, wheelScale);
      }

      // Taxi roof sign (applies to both Ambassador & Padmini taxis!)
      if (kind === 'taxi') {
        addBox(len * 0.58, 1.8, wid * 0.88, -halfL * 0.14, 22.8, 0, accentMat);
        const taxiSignMat = new THREE.MeshStandardMaterial({
          color: 0xffd866,
          emissive: 0xffb833,
          emissiveIntensity: 1.5,
          roughness: 0.25,
        });
        this.mats.push(taxiSignMat);
        addBox(6.8, 3.4, 12.2, -halfL * 0.12, 25.0, 0, taxiSignMat);
      }

      // Police siren lightbar (preserved attachment node name `siren_lightbar`)
      if (kind === 'police_cruiser') {
        const sirenGroup = new THREE.Group();
        sirenGroup.name = 'siren_lightbar';
        bodyPivot.add(sirenGroup);
        addBox(3.5, 6.8, wid * 0.52, halfL * 1.02, 10.6, 0, this.darkTrimMat);
        addBodyPart(new THREE.CylinderGeometry(0.22, 0.35, 22, 6), -halfL * 0.78, 24, halfW * 0.74, this.chromeMat);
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
        const barY = archetype === 'police_jeep' ? 27.2 : 24.8;
        addBox(4.8, 2.0, 4.2, -halfL * 0.1, barY, 0, this.chromeMat, 0, sirenGroup);
        lightbarRed = addBox(4.6, 3.2, 7.6, -halfL * 0.1, barY + 0.4, -5.4, sirenRedMat, 0, sirenGroup);
        lightbarBlue = addBox(4.6, 3.2, 7.6, -halfL * 0.1, barY + 0.4, 5.4, sirenBlueMat, 0, sirenGroup);
      }
    }

    // Volumetric road headlight beams attached to preserved `headlight_cones` group inside bodyPivot
    if (archetype !== 'speedboat') {
      const conesGroup = new THREE.Group();
      conesGroup.name = 'headlight_cones';
      bodyPivot.add(conesGroup);
      const coneOffsets =
        archetype === 'chetak_scooter' || archetype === 'enfield_bullet' || archetype === 'auto_rickshaw'
          ? [0]
          : [halfW * 0.56, -halfW * 0.56];
      for (const cz of coneOffsets) {
        const cone = new THREE.Mesh(this.headlightConeGeo, this.headlightBeamMat);
        cone.position.set(halfL * 0.94, 9.2, cz);
        cone.scale.set(1, 0.2, 1);
        conesGroup.add(cone);
        headlightCones.push(cone);
      }
    }

    // Stage 2: Seated Indian RHD Driver Silhouette (uses shared character geometries, zero extra geo allocs)
    const driverGroup = new THREE.Group();
    driverGroup.name = 'driver_silhouette';
    const defaultDriverShirtHex =
      kind === 'police_cruiser' || archetype === 'swat_van'
        ? 0xa89262
        : archetype === 'auto_rickshaw'
          ? 0x9c885a
          : MADRAS_SHIRT_COLORS[hashSeed(seed, 89) % MADRAS_SHIRT_COLORS.length] ?? 0xd8d3c6;
    const driverShirtMat = new THREE.MeshStandardMaterial({
      color: defaultDriverShirtHex,
      roughness: 0.88,
      metalness: 0.02,
    });
    this.mats.push(driverShirtMat);

    const driverSkin =
      SOUTH_INDIAN_SKIN_TONES[hashSeed(seed, 97) % SOUTH_INDIAN_SKIN_TONES.length] ??
      SOUTH_INDIAN_SKIN_TONES[0];
    const driverSkinMat = this.getSkinMat(driverSkin.int);
    const driverHairMat = this.getHairMat(0x141214);

    const driverTorso = new THREE.Mesh(this.torsoChestGeo, driverShirtMat);
    driverTorso.scale.set(0.95, 0.9, 0.95);
    driverTorso.position.set(0, 2.6, 0);
    const driverHead = new THREE.Mesh(this.headCraniumGeo, driverSkinMat);
    driverHead.position.set(0.3, 6.4, 0);
    const driverHair = new THREE.Mesh(this.hairShortGeo, driverHairMat);
    driverHair.position.set(0.1, 6.95, 0);
    const driverArmL = new THREE.Mesh(this.upperArmGeo, driverShirtMat);
    driverArmL.rotation.z = 1.05;
    driverArmL.position.set(2.1, 3.6, -2.0);
    const driverArmR = new THREE.Mesh(this.upperArmGeo, driverShirtMat);
    driverArmR.rotation.z = 1.05;
    driverArmR.position.set(2.1, 3.6, 2.0);
    driverGroup.add(driverTorso, driverHead, driverHair, driverArmL, driverArmR);

    // Position per vehicle archetype (Indian RHD = +Z right seat for cars/buses/lorries, center saddle for 2W/3W/boat)
    if (archetype === 'chetak_scooter' || archetype === 'enfield_bullet') {
      driverGroup.position.set(-halfL * 0.12, 11.2, 0);
    } else if (archetype === 'auto_rickshaw') {
      driverGroup.position.set(halfL * 0.16, 11.4, 0);
    } else if (archetype === 'speedboat') {
      driverGroup.position.set(-halfL * 0.16, 12.6, wid * 0.18);
    } else if (archetype === 'mtc_bus') {
      driverGroup.position.set(halfL * 0.72, 18.2, halfW * 0.42);
    } else if (archetype === 'tata_lorry') {
      driverGroup.position.set(halfL * 0.56, 17.8, halfW * 0.36);
    } else if (archetype === 'swat_van') {
      driverGroup.position.set(halfL * 0.38, 16.4, halfW * 0.34);
    } else if (archetype === 'police_jeep') {
      driverGroup.position.set(halfL * 0.04, 15.2, halfW * 0.36);
    } else {
      // Ambassador, Padmini, Maruti 800, Contessa RHD front-right seat
      driverGroup.position.set(-halfL * 0.04, 12.4, halfW * 0.34);
    }
    bodyPivot.add(driverGroup);
    lodDetailMeshes.push(driverGroup);

    return {
      group,
      bodyPivot,
      proceduralRoot,
      kind,
      archetype,
      wheels,
      frontWheelPivots,
      chassisMat,
      brakeLightMat,
      headlightMat: this.headlightMat,
      indicatorLeftMat,
      indicatorRightMat,
      glassMat: this.glassMat,
      baseColor,
      baseRoughness,
      baseClearcoat,
      baseClearcoatRoughness,
      headlightCones,
      lightbarRed,
      lightbarBlue,
      sirenRedMat,
      sirenBlueMat,
      wakeMesh,
      glbRoot: null,
      isGlbReplaced: false,
      glassMeshes,
      glassClonedForDamage: false,
      damageTier: 0,
      driverGroup,
      driverShirtMat,
      defaultDriverShirtHex,
      lodDetailMeshes,
      shadowCasters,
      currentLod: 0,
      prevSpeed: 0,
      prevAngle: 0,
      suspPitch: 0,
      suspRoll: 0,
      steerAngle: 0,
      leftDoorPivot,
      rightDoorPivot,
      steeringWheel,
      driverArmL,
      driverArmR,
      doorOpenAmount: 0,
    };
  }

  /**
   * Builds a 7.5-heads-tall (~23.5 wu = 1.74 m) realistic anatomical 1987 Madras 3D human figure
   * grounded at y = 0 facing local +X, with UV-mapped face texture, cloth normal map, sculpted hair,
   * authentic Madras outfits, and articulated hips/knees/shoulders/elbows + GLB-compatible attachments.
   */
  public createCharacter(
    variant: CharacterSpriteVariant,
    isBoss: boolean,
    castShadow: boolean,
    seed = 0
  ): CharacterRig {
    const group = new THREE.Group();
    const bodyGroup = new THREE.Group();
    group.add(bodyGroup);

    const proceduralRoot = new THREE.Group();
    proceduralRoot.name = 'procedural_character_root';
    bodyGroup.add(proceduralRoot);

    const variation = resolveCharacterVariation(seed, variant, isBoss);
    const skinMat = this.getSkinMat(variation.skinInt);
    const hairMat = this.getHairMat(variation.hairInt);
    const faceMat = this.getFaceMat(variation.skinHex, {
      moustache: variation.moustache,
      sunglasses: variation.sunglasses,
      bindi: variation.bindi,
      ageLines: variation.ageLines,
    });

    const shirtMat = new THREE.MeshStandardMaterial({
      color: variation.shirtInt,
      roughness: 0.89,
      metalness: 0.02,
      normalMap: this.clothNormalMap ?? null,
      normalScale: new THREE.Vector2(0.62, 0.62),
    });
    const pantsMat = new THREE.MeshStandardMaterial({
      color: variation.pantsInt,
      roughness: 0.92,
      metalness: 0.02,
      normalMap: this.clothNormalMap ?? null,
      normalScale: new THREE.Vector2(0.68, 0.68),
    });
    const accentClothMat = new THREE.MeshStandardMaterial({
      color: variation.accentInt,
      roughness: 0.86,
      metalness: 0.04,
      normalMap: this.clothNormalMap ?? null,
      normalScale: new THREE.Vector2(0.55, 0.55),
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
    this.mats.push(shirtMat, pantsMat, accentClothMat, umbrellaCanopyMat, ringMat);

    // Soft grounded contact shadow (preserved on GLB replace)
    const shadowDisc = new THREE.Mesh(this.contactShadowGeo, this.contactShadowMat);
    shadowDisc.name = 'contact_shadow';
    shadowDisc.scale.set(20, 1, 20);
    shadowDisc.position.y = 0.25;
    group.add(shadowDisc);

    // Subtle ground indicator ring (preserved on GLB replace)
    const ringMesh = new THREE.Mesh(this.ringGeo, ringMat);
    ringMesh.name = 'gameplay_ring';
    ringMesh.position.y = 0.55;
    group.add(ringMesh);

    const finalScale = isBoss ? 1.12 : variation.heightScale;
    bodyGroup.scale.setScalar(finalScale);

    // Pelvis group at athletic hip height y = 11.4 (enables natural pelvis counter-rotation & hip sway!)
    const pelvisGroup = new THREE.Group();
    pelvisGroup.position.set(0, 11.4, 0);
    proceduralRoot.add(pelvisGroup);

    const pelvisMesh = new THREE.Mesh(this.pelvisGeo, pantsMat);
    pelvisMesh.position.y = 0.25;
    pelvisMesh.castShadow = castShadow;
    pelvisMesh.receiveShadow = true;
    pelvisGroup.add(pelvisMesh);

    // Articulated two-segment legs (hip -> sculpted thigh -> knee cap -> sculpted calf -> sneaker)
    const makeLeg = (zOffset: number): { hip: THREE.Group; knee: THREE.Group } => {
      const hip = new THREE.Group();
      hip.position.set(0, -0.35, zOffset);
      const thigh = new THREE.Mesh(this.thighGeo, pantsMat);
      thigh.castShadow = castShadow;
      thigh.receiveShadow = true;
      hip.add(thigh);

      const knee = new THREE.Group();
      knee.position.set(0, -5.35, 0);
      const kneeCap = new THREE.Mesh(this.kneeCapGeo, pantsMat);
      kneeCap.receiveShadow = true;
      const calf = new THREE.Mesh(this.calfGeo, pantsMat);
      calf.castShadow = castShadow;
      calf.receiveShadow = true;
      const shoeSole = new THREE.Mesh(this.shoeSoleGeo, this.shoeMat);
      const shoeUpper = new THREE.Mesh(this.shoeUpperGeo, this.shoeMat);
      const shoeHeel = new THREE.Mesh(this.shoeHeelGeo, this.leatherMat);
      shoeSole.castShadow = castShadow;
      shoeSole.receiveShadow = true;
      shoeUpper.castShadow = castShadow;
      shoeUpper.receiveShadow = true;
      shoeHeel.receiveShadow = true;
      knee.add(kneeCap, calf, shoeSole, shoeUpper, shoeHeel);
      hip.add(knee);
      return { hip, knee };
    };

    const leftLegParts = makeLeg(-1.18);
    const rightLegParts = makeLeg(1.18);
    const leftLeg = leftLegParts.hip;
    const rightLeg = rightLegParts.hip;
    const leftKnee = leftLegParts.knee;
    const rightKnee = rightLegParts.knee;
    pelvisGroup.add(leftLeg, rightLeg);

    // Draped lungi/veshti or pleated saree wrap over lower body
    if (variation.outfitStyle === 'lungi') {
      const lungi = new THREE.Mesh(this.lungiSkirtGeo, pantsMat);
      lungi.position.set(0, -4.4, 0);
      lungi.castShadow = castShadow;
      lungi.receiveShadow = true;
      pelvisGroup.add(lungi);
      const borderGeo = new THREE.CylinderGeometry(2.36, 2.42, 0.85, 14);
      borderGeo.scale(0.75, 1.0, 1.06);
      this.geos.push(borderGeo);
      const border = new THREE.Mesh(borderGeo, accentClothMat);
      border.position.set(0, -8.55, 0);
      border.receiveShadow = true;
      pelvisGroup.add(border);
    } else if (variation.outfitStyle === 'saree') {
      const skirt = new THREE.Mesh(this.sareeSkirtGeo, pantsMat);
      skirt.position.set(0, -4.8, 0);
      skirt.castShadow = castShadow;
      skirt.receiveShadow = true;
      pelvisGroup.add(skirt);
      const hemGeo = new THREE.CylinderGeometry(2.74, 2.86, 1.05, 16);
      hemGeo.scale(0.76, 1.0, 1.08);
      this.geos.push(hemGeo);
      const hem = new THREE.Mesh(hemGeo, accentClothMat);
      hem.position.set(0, -9.25, 0);
      hem.receiveShadow = true;
      pelvisGroup.add(hem);
    }

    // Articulated upper torso group (relative to bodyGroup, y = 11.4)
    const torsoGroup = new THREE.Group();
    torsoGroup.position.set(0, 11.4, 0);
    proceduralRoot.add(torsoGroup);

    const belt = new THREE.Mesh(this.beltGeo, this.leatherMat);
    belt.position.y = 0.85;
    belt.receiveShadow = true;
    const waist = new THREE.Mesh(this.torsoWaistGeo, shirtMat);
    waist.position.y = 2.3;
    waist.castShadow = castShadow;
    waist.receiveShadow = true;
    const chest = new THREE.Mesh(this.torsoChestGeo, shirtMat);
    chest.position.y = 5.3;
    chest.castShadow = castShadow;
    chest.receiveShadow = true;
    const collar = new THREE.Mesh(this.collarGeo, shirtMat);
    collar.position.y = 7.6;
    collar.receiveShadow = true;
    torsoGroup.add(belt, waist, chest, collar);

    // Shoulder group enables crisp shoulder counter-twist vs pelvis during locomotion!
    const shoulderGroup = new THREE.Group();
    shoulderGroup.position.set(0, 6.75, 0);
    torsoGroup.add(shoulderGroup);

    // Outfit-specific layered 1987 Madras garments & tailored jacket lapels for Kai
    if (variant.startsWith('kai')) {
      // Open-front Madras jacket collar & dark tee undershirt + rear shoulder seam
      const teeGeo = new THREE.BoxGeometry(0.45, 5.2, 1.55);
      const lapelGeo = new THREE.BoxGeometry(0.55, 4.6, 0.75);
      const yokeGeo = new THREE.BoxGeometry(0.32, 0.55, 4.4);
      this.geos.push(teeGeo, lapelGeo, yokeGeo);
      const tee = new THREE.Mesh(teeGeo, pantsMat);
      tee.position.set(1.62, -2.0, 0);
      const lapelL = new THREE.Mesh(lapelGeo, shirtMat);
      lapelL.position.set(1.68, -1.7, -1.05);
      lapelL.rotation.x = 0.08;
      const lapelR = new THREE.Mesh(lapelGeo, shirtMat);
      lapelR.position.set(1.68, -1.7, 1.05);
      lapelR.rotation.x = -0.08;
      const backYoke = new THREE.Mesh(yokeGeo, pantsMat);
      backYoke.position.set(-1.62, -0.35, 0);
      shoulderGroup.add(tee, lapelL, lapelR, backYoke);
    } else if (variation.outfitStyle === 'saree') {
      const palluGeo = new THREE.BoxGeometry(4.1, 0.95, 1.85);
      this.geos.push(palluGeo);
      const pallu = new THREE.Mesh(palluGeo, accentClothMat);
      pallu.position.set(0.25, -1.25, -0.25);
      pallu.rotation.set(0.52, 0.16, 0.72);
      shoulderGroup.add(pallu);
    } else if (variation.outfitStyle === 'bush_shirt' || variation.outfitStyle === 'khaki_police') {
      const pocketGeo = new THREE.BoxGeometry(0.4, 1.25, 1.1);
      this.geos.push(pocketGeo);
      const pL = new THREE.Mesh(pocketGeo, shirtMat);
      pL.position.set(1.72, -1.35, -1.05);
      const pR = new THREE.Mesh(pocketGeo, shirtMat);
      pR.position.set(1.72, -1.35, 1.05);
      shoulderGroup.add(pL, pR);

      if (variation.outfitStyle === 'khaki_police') {
        // Sam Browne diagonal leather belt + brass shoulder badges
        const strapGeo = new THREE.BoxGeometry(3.8, 0.52, 0.72);
        this.geos.push(strapGeo);
        const strap = new THREE.Mesh(strapGeo, this.leatherMat);
        strap.position.set(0.18, -1.9, 0);
        strap.rotation.set(0.55, 0.1, 0.68);
        const epGeo = new THREE.BoxGeometry(1.1, 0.32, 1.2);
        this.geos.push(epGeo);
        const epL = new THREE.Mesh(epGeo, this.brassMat);
        epL.position.set(0, 0.85, -2.3);
        const epR = new THREE.Mesh(epGeo, this.brassMat);
        epR.position.set(0, 0.85, 2.3);
        shoulderGroup.add(strap, epL, epR);
      }
    } else if (variant === 'boss_rathnavel') {
      const tieGeo = new THREE.BoxGeometry(0.45, 4.4, 0.75);
      this.geos.push(tieGeo);
      const tie = new THREE.Mesh(tieGeo, accentClothMat);
      tie.position.set(1.78, -2.0, 0);
      shoulderGroup.add(tie);
    }

    // Articulated two-segment arms with rolled sleeve cuffs, elbow joints, curled fingers & hand sockets
    const makeArm = (
      zOffset: number,
      handName: string
    ): { shoulder: THREE.Group; elbow: THREE.Group; handSocket: THREE.Group } => {
      const shoulder = new THREE.Group();
      shoulder.position.set(0.08, -0.05, zOffset);
      const deltoid = new THREE.Mesh(this.deltoidGeo, shirtMat);
      deltoid.castShadow = castShadow;
      deltoid.receiveShadow = true;
      const upper = new THREE.Mesh(this.upperArmGeo, shirtMat);
      upper.castShadow = castShadow;
      upper.receiveShadow = true;
      const cuff = new THREE.Mesh(this.sleeveCuffGeo, shirtMat);
      cuff.receiveShadow = true;
      shoulder.add(deltoid, upper, cuff);

      const elbow = new THREE.Group();
      elbow.position.set(0, -3.85, 0);
      const elbowCap = new THREE.Mesh(this.elbowJointGeo, skinMat);
      elbowCap.receiveShadow = true;
      const fore = new THREE.Mesh(this.forearmGeo, skinMat);
      fore.castShadow = castShadow;
      fore.receiveShadow = true;
      const palm = new THREE.Mesh(this.handPalmGeo, skinMat);
      const fingers = new THREE.Mesh(this.handFingersGeo, skinMat);
      const thumb = new THREE.Mesh(this.handThumbGeo, skinMat);
      palm.castShadow = castShadow;
      palm.receiveShadow = true;
      fingers.receiveShadow = true;
      elbow.add(elbowCap, fore, palm, fingers, thumb);

      // Articulated wrist/hand socket aligned so local +X points down the barrel when arm aims forward (+PI/2)
      const handSocket = new THREE.Group();
      handSocket.name = handName;
      handSocket.position.set(0.16, -3.72, 0);
      handSocket.rotation.z = -Math.PI * 0.5;
      elbow.add(handSocket);

      shoulder.add(elbow);
      return { shoulder, elbow, handSocket };
    };

    const leftArmParts = makeArm(-2.82, 'hand_L');
    const rightArmParts = makeArm(2.82, 'hand_R');
    const leftArm = leftArmParts.shoulder;
    const rightArm = rightArmParts.shoulder;
    const leftElbow = leftArmParts.elbow;
    const rightElbow = rightArmParts.elbow;
    const leftHandSocket = leftArmParts.handSocket;
    const rightHandSocket = rightArmParts.handSocket;
    shoulderGroup.add(leftArm, rightArm);

    // Sculpted anatomical head group (7.5-heads scale -> crown reaches y ~ 24.4 wu)
    const headGroup = new THREE.Group();
    headGroup.position.set(0.18, 1.35, 0);
    shoulderGroup.add(headGroup);

    const neck = new THREE.Mesh(this.neckGeo, skinMat);
    neck.position.set(0.04, 0.72, 0);
    neck.receiveShadow = true;
    const cranium = new THREE.Mesh(this.headCraniumGeo, faceMat);
    cranium.position.set(0.04, 2.7, 0);
    cranium.castShadow = castShadow;
    cranium.receiveShadow = true;
    const jaw = new THREE.Mesh(this.jawGeo, skinMat);
    jaw.position.set(0.24, 1.92, 0);
    jaw.receiveShadow = true;
    const nose = new THREE.Mesh(this.noseGeo, skinMat);
    nose.position.set(1.78, 2.55, 0);
    const brow = new THREE.Mesh(this.browRidgeGeo, skinMat);
    brow.position.set(1.52, 3.05, 0);
    const earL = new THREE.Mesh(this.earGeo, skinMat);
    earL.position.set(-0.1, 2.6, -1.48);
    const earR = new THREE.Mesh(this.earGeo, skinMat);
    earR.position.set(-0.1, 2.6, 1.48);
    headGroup.add(neck, cranium, jaw, nose, brow, earL, earR);

    // Sculpted 3D hair & headgear per variation
    if (variation.hairStyle === 'side_parted') {
      const hair = new THREE.Mesh(this.hairPompadourGeo, hairMat);
      hair.position.set(-0.12, 3.08, 0);
      hair.rotation.z = 0.08;
      headGroup.add(hair);
    } else if (variation.hairStyle === 'bun') {
      const base = new THREE.Mesh(this.hairShortGeo, hairMat);
      base.position.set(-0.14, 2.95, 0);
      const bun = new THREE.Mesh(this.hairBunGeo, hairMat);
      bun.position.set(-1.62, 2.25, 0);
      const gajra = new THREE.Mesh(this.hairBunGeo, this.jasmineMat);
      gajra.scale.set(0.45, 0.72, 0.82);
      gajra.position.set(-1.35, 2.45, 0);
      headGroup.add(base, bun, gajra);
    } else if (variation.hairStyle === 'long_braid') {
      const base = new THREE.Mesh(this.hairShortGeo, hairMat);
      base.position.set(-0.14, 2.95, 0);
      const braid = new THREE.Mesh(this.hairBraidGeo, hairMat);
      braid.position.set(-1.55, 0.4, 0);
      braid.rotation.z = 0.22;
      headGroup.add(base, braid);
    } else if (variation.hairStyle === 'turban') {
      const wrap = new THREE.Mesh(this.turbanBaseGeo, accentClothMat);
      wrap.position.set(-0.05, 3.65, 0);
      const crown = new THREE.Mesh(this.turbanCrownGeo, accentClothMat);
      crown.position.set(-0.05, 3.6, 0);
      headGroup.add(wrap, crown);
    } else if (variation.hairStyle === 'police_cap') {
      const base = new THREE.Mesh(this.hairShortGeo, hairMat);
      base.position.set(-0.12, 2.92, 0);
      const capCrownGeo = new THREE.CylinderGeometry(1.88, 1.68, 1.15, 12);
      const capVisorGeo = new THREE.BoxGeometry(1.5, 0.3, 2.4);
      this.geos.push(capCrownGeo, capVisorGeo);
      const capCrown = new THREE.Mesh(capCrownGeo, shirtMat);
      capCrown.position.set(-0.05, 4.25, 0);
      const capVisor = new THREE.Mesh(capVisorGeo, this.leatherMat);
      capVisor.position.set(1.5, 3.72, 0);
      capVisor.rotation.z = -0.18;
      const badgeGeo = new THREE.BoxGeometry(0.25, 0.45, 0.45);
      this.geos.push(badgeGeo);
      const badge = new THREE.Mesh(badgeGeo, this.brassMat);
      badge.position.set(1.78, 4.28, 0);
      headGroup.add(base, capCrown, capVisor, badge);
    } else {
      const hair = new THREE.Mesh(this.hairShortGeo, hairMat);
      hair.position.set(-0.14, 2.98, 0);
      headGroup.add(hair);
    }

    if (variation.sunglasses) {
      const shades = new THREE.Mesh(this.shadesGeo, this.darkTrimMat);
      shades.position.set(1.68, 2.8, 0);
      headGroup.add(shades);
    }

    // Weapon socket parented directly inside rightHandSocket so guns & pipes track every arm/hand motion!
    const weaponGroup = new THREE.Group();
    weaponGroup.name = 'weapon_socket';
    weaponGroup.position.set(0, 0, 0);
    rightHandSocket.add(weaponGroup);

    type WeaponPartSpec = {
      geo: THREE.BufferGeometry;
      mat: THREE.Material;
      pos: [number, number, number];
      rot?: [number, number, number];
      name?: string;
    };

    const makeWeaponMesh = (parts: WeaponPartSpec[]) => {
      const wg = new THREE.Group();
      for (const p of parts) {
        this.geos.push(p.geo);
        const mesh = new THREE.Mesh(p.geo, p.mat);
        mesh.position.set(p.pos[0], p.pos[1], p.pos[2]);
        if (p.rot) mesh.rotation.set(p.rot[0], p.rot[1], p.rot[2]);
        if (p.name) mesh.name = p.name;
        mesh.castShadow = castShadow;
        mesh.receiveShadow = true;
        wg.add(mesh);
      }
      wg.visible = false;
      weaponGroup.add(wg);
      return wg;
    };

    // 1. Iron Pipe: galvanized shaft + wrapped grip tape + heavy threaded collar flange at tip
    const pipeMesh = makeWeaponMesh([
      { geo: new THREE.CylinderGeometry(0.46, 0.48, 13.4, 10).rotateZ(Math.PI / 2), mat: this.chromeMat, pos: [4.6, 0.05, 0] },
      { geo: new THREE.CylinderGeometry(0.56, 0.56, 3.4, 10).rotateZ(Math.PI / 2), mat: this.weaponGripMat, pos: [0.3, 0.05, 0] },
      { geo: new THREE.CylinderGeometry(0.72, 0.72, 1.35, 10).rotateZ(Math.PI / 2), mat: this.weaponMetalMat, pos: [10.8, 0.05, 0] },
      { geo: new THREE.CylinderGeometry(0.58, 0.58, 0.55, 8).rotateZ(Math.PI / 2), mat: this.weaponMetalMat, pos: [-2.0, 0.05, 0] },
    ]);

    // 2. 9mm Service Pistol: lower receiver, angled grip, trigger guard, barrel, sights & ANIMATED top slide!
    const pistolMesh = makeWeaponMesh([
      // Lower frame
      { geo: new THREE.BoxGeometry(5.2, 0.72, 1.06), mat: this.weaponMetalMat, pos: [2.1, 0.35, 0] },
      // Angled ergonomic pistol grip
      { geo: new THREE.BoxGeometry(1.48, 2.75, 1.0), mat: this.weaponGripMat, pos: [0.05, -0.82, 0], rot: [0, 0, -0.2] },
      // Trigger guard loop + trigger
      { geo: new THREE.BoxGeometry(1.6, 0.24, 0.42), mat: this.weaponMetalMat, pos: [1.65, -0.42, 0] },
      { geo: new THREE.BoxGeometry(0.24, 0.75, 0.42), mat: this.weaponMetalMat, pos: [2.35, -0.1, 0] },
      // Protruding blued-steel barrel muzzle
      { geo: new THREE.CylinderGeometry(0.28, 0.28, 1.25, 8).rotateZ(Math.PI / 2), mat: this.weaponBluedMat, pos: [4.95, 0.85, 0] },
      // Animated blowback top slide (kicks back along -X on every shot)
      { geo: new THREE.BoxGeometry(5.55, 0.86, 1.12), mat: this.weaponBluedMat, pos: [2.22, 0.92, 0], name: 'pistol_slide' },
      // Front & rear iron sights
      { geo: new THREE.BoxGeometry(0.32, 0.34, 0.28), mat: this.chromeMat, pos: [4.7, 1.48, 0] },
      { geo: new THREE.BoxGeometry(0.32, 0.3, 0.82), mat: this.weaponBluedMat, pos: [-0.28, 1.44, 0] },
    ]);
    const weaponSlideMesh = pistolMesh.getObjectByName('pistol_slide');

    // 3. Port SMG: machined receiver, perforated barrel shroud, curved mag, folding stock & ANIMATED charging bolt!
    const smgMesh = makeWeaponMesh([
      // Main stamped receiver
      { geo: new THREE.BoxGeometry(6.8, 1.65, 1.38), mat: this.weaponMetalMat, pos: [2.3, 0.52, 0] },
      // Perforated barrel shroud + muzzle compensator
      { geo: new THREE.CylinderGeometry(0.56, 0.56, 4.4, 10).rotateZ(Math.PI / 2), mat: this.weaponBluedMat, pos: [7.5, 0.72, 0] },
      { geo: new THREE.CylinderGeometry(0.42, 0.48, 1.1, 8).rotateZ(Math.PI / 2), mat: this.chromeMat, pos: [10.0, 0.72, 0] },
      // Animated side charging bolt
      { geo: new THREE.BoxGeometry(1.15, 0.42, 0.52), mat: this.chromeMat, pos: [3.6, 0.92, 0.78], name: 'smg_bolt' },
      // Angled 30-round magazine
      { geo: new THREE.BoxGeometry(1.18, 4.35, 0.86), mat: this.weaponBluedMat, pos: [4.45, -1.75, 0], rot: [0, 0, 0.14] },
      // Pistol grip
      { geo: new THREE.BoxGeometry(1.42, 2.75, 1.02), mat: this.weaponGripMat, pos: [0.08, -0.92, 0], rot: [0, 0, -0.22] },
      // Forehand grip shroud
      { geo: new THREE.BoxGeometry(2.6, 1.05, 1.24), mat: this.weaponGripMat, pos: [6.5, 0.1, 0] },
      // Folded wire buttstock rail
      { geo: new THREE.BoxGeometry(4.4, 0.34, 0.34), mat: this.weaponMetalMat, pos: [-2.4, 0.52, 0.42] },
      { geo: new THREE.BoxGeometry(0.45, 2.1, 0.95), mat: this.weaponGripMat, pos: [-4.45, -0.25, 0.2] },
      // Sights
      { geo: new THREE.BoxGeometry(0.4, 0.5, 0.34), mat: this.weaponBluedMat, pos: [9.2, 1.38, 0] },
    ]);
    const weaponSmgBoltMesh = smgMesh.getObjectByName('smg_bolt');

    // 4. Harbour Pump Shotgun: blued barrel + magazine tube + receiver + ANIMATED walnut pump forend + full stock!
    const shotgunMesh = makeWeaponMesh([
      // Long blued upper barrel
      { geo: new THREE.CylinderGeometry(0.42, 0.44, 12.6, 10).rotateZ(Math.PI / 2), mat: this.weaponBluedMat, pos: [6.4, 0.96, 0] },
      // Under-barrel tubular magazine
      { geo: new THREE.CylinderGeometry(0.38, 0.38, 9.6, 10).rotateZ(Math.PI / 2), mat: this.weaponMetalMat, pos: [5.4, 0.2, 0] },
      // Steel receiver + brass shell ejection glint
      { geo: new THREE.BoxGeometry(4.4, 1.72, 1.38), mat: this.weaponMetalMat, pos: [1.55, 0.42, 0] },
      { geo: new THREE.BoxGeometry(1.15, 0.52, 0.18), mat: this.brassMat, pos: [2.1, 0.72, 0.68] },
      // Animated ribbed walnut pump forend (cycles back & forth after every blast!)
      { geo: new THREE.BoxGeometry(4.2, 1.22, 1.48), mat: this.woodStockMat, pos: [6.65, 0.08, 0], name: 'shotgun_pump' },
      // Carved walnut wrist grip + full shoulder buttstock
      { geo: new THREE.BoxGeometry(2.2, 1.32, 1.18), mat: this.woodStockMat, pos: [-1.15, -0.32, 0], rot: [0, 0, 0.24] },
      { geo: new THREE.BoxGeometry(4.4, 2.15, 1.32), mat: this.woodStockMat, pos: [-4.15, -0.78, 0], rot: [0, 0, 0.06] },
      { geo: new THREE.BoxGeometry(0.45, 2.22, 1.36), mat: this.weaponGripMat, pos: [-6.35, -0.92, 0] },
      // Brass bead front sight
      { geo: new THREE.SphereGeometry(0.22, 6, 6), mat: this.brassMat, pos: [12.4, 1.44, 0] },
    ]);
    const weaponShotgunPumpMesh = shotgunMesh.getObjectByName('shotgun_pump');

    // 5. Monsoon Molotov: tinted glass bottle + amber fuel core + cloth wick + layered flame
    const throwableMesh = makeWeaponMesh([
      { geo: new THREE.CylinderGeometry(0.95, 1.08, 2.9, 10), mat: this.molotovGlassMat, pos: [0.95, 0.4, 0] },
      { geo: new THREE.CylinderGeometry(0.76, 0.86, 1.8, 8), mat: this.flameTipMat, pos: [0.95, -0.05, 0] },
      { geo: new THREE.CylinderGeometry(0.42, 0.72, 1.15, 8), mat: this.molotovGlassMat, pos: [0.95, 2.35, 0] },
      { geo: new THREE.BoxGeometry(0.55, 1.1, 0.45), mat: this.jasmineMat, pos: [0.95, 3.1, 0], rot: [0, 0, 0.25] },
      { geo: new THREE.ConeGeometry(0.68, 1.55, 7), mat: this.flameTipMat, pos: [1.02, 3.95, 0] },
    ]);

    // 6. Port Frag Grenade: segmented olive cast-iron body + fuse collar + spoon + brass ring
    const grenadeMesh = makeWeaponMesh([
      { geo: new THREE.SphereGeometry(1.18, 10, 8), mat: this.grenadeOliveMat, pos: [0.85, 0.25, 0] },
      { geo: new THREE.CylinderGeometry(0.52, 0.62, 0.72, 8), mat: this.weaponMetalMat, pos: [0.85, 1.48, 0] },
      { geo: new THREE.BoxGeometry(0.24, 1.85, 0.45), mat: this.weaponMetalMat, pos: [1.65, 0.85, 0], rot: [0, 0, -0.22] },
      { geo: new THREE.TorusGeometry(0.42, 0.1, 6, 10), mat: this.brassMat, pos: [0.35, 1.62, 0.25] },
    ]);

    // Dynamic 3D Star-Cone Muzzle Flash attached to weaponGroup (positioned at gun tip when firing)
    const weaponMuzzleFlashMat = new THREE.MeshBasicMaterial({
      color: 0xffdf7a,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.mats.push(weaponMuzzleFlashMat);
    const weaponMuzzleFlash = new THREE.Mesh(this.muzzleStarGeo, weaponMuzzleFlashMat);
    weaponMuzzleFlash.position.set(5.8, 0.9, 0);
    weaponMuzzleFlash.visible = false;
    weaponGroup.add(weaponMuzzleFlash);

    // Curved translucent melee swing motion-arc ribbon attached to rightHandSocket
    const meleeTrailMat = new THREE.MeshBasicMaterial({
      color: 0xffe4b8,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.mats.push(meleeTrailMat);
    const meleeTrailMesh = new THREE.Mesh(this.meleeArcGeo, meleeTrailMat);
    meleeTrailMesh.position.set(2.2, 0, 0);
    meleeTrailMesh.visible = false;
    rightHandSocket.add(meleeTrailMesh);

    // Optional monsoon umbrella (preserved on GLB replace)
    const umbrellaGroup = new THREE.Group();
    umbrellaGroup.name = 'umbrella_group';
    umbrellaGroup.position.set(0, 13.8, 0);
    const pole = new THREE.Mesh(this.umbrellaPoleGeo, this.chromeMat);
    pole.position.y = 3;
    const dome = new THREE.Mesh(this.umbrellaDomeGeo, umbrellaCanopyMat);
    dome.position.y = 9.2;
    umbrellaGroup.add(pole, dome);
    umbrellaGroup.visible = false;
    bodyGroup.add(umbrellaGroup);

    // Stage 2: Pre-cache LOD0 fine detail meshes & shadow casters once at rig creation (zero per-frame traversal)
    const charLodDetailMeshes: THREE.Object3D[] = [];
    const charShadowCasters: THREE.Mesh[] = [];
    proceduralRoot.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        if (mesh.castShadow) {
          charShadowCasters.push(mesh);
        }
        const geo = mesh.geometry;
        if (
          geo === this.noseGeo ||
          geo === this.earGeo ||
          geo === this.browRidgeGeo ||
          geo === this.shadesGeo ||
          geo === this.beltGeo ||
          geo === this.collarGeo ||
          geo === this.handThumbGeo ||
          geo === this.handFingersGeo ||
          geo === this.sleeveCuffGeo ||
          geo === this.kneeCapGeo ||
          geo === this.elbowJointGeo ||
          geo === this.shoeHeelGeo ||
          geo === this.hairBunGeo ||
          geo === this.hairBraidGeo
        ) {
          charLodDetailMeshes.push(mesh);
        }
      }
    });

    return {
      group,
      bodyGroup,
      proceduralRoot,
      pelvisGroup,
      torsoGroup,
      shoulderGroup,
      headGroup,
      leftLeg,
      rightLeg,
      leftKnee,
      rightKnee,
      leftArm,
      rightArm,
      leftElbow,
      rightElbow,
      rightHandSocket,
      leftHandSocket,
      weaponGroup,
      weaponMeshes: {
        pipe: pipeMesh,
        pistol: pistolMesh,
        smg: smgMesh,
        shotgun: shotgunMesh,
        throwable: throwableMesh,
        grenade: grenadeMesh,
      },
      weaponSlideMesh,
      weaponSmgBoltMesh,
      weaponShotgunPumpMesh,
      weaponMuzzleFlash,
      weaponMuzzleFlashMat,
      meleeTrailMesh,
      meleeTrailMat,
      umbrellaGroup,
      umbrellaCanopyMat,
      ringMesh,
      ringMat,
      shirtMat,
      pantsMat,
      baseShirtColor: new THREE.Color(variation.shirtInt),
      outfitStyle: variation.outfitStyle,
      hairStyle: variation.hairStyle,
      heightScale: finalScale,
      glbMixer: null,
      glbClips: [],
      glbRoot: null,
      isGlbReplaced: false,
      lodDetailMeshes: charLodDetailMeshes,
      shadowCasters: charShadowCasters,
      currentLod: 0,
    };
  }

  public updateCharacterWeaponVisual(rig: CharacterRig, weapon: WeaponId): void {
    rig.weaponGroup.visible = weapon !== 'fists';
    rig.weaponMeshes.pipe.visible = weapon === 'pipe';
    rig.weaponMeshes.pistol.visible = weapon === 'pistol';
    rig.weaponMeshes.smg.visible = weapon === 'smg';
    rig.weaponMeshes.shotgun.visible = weapon === 'shotgun';
    rig.weaponMeshes.throwable.visible = weapon === 'molotov';
    if (rig.weaponMeshes.grenade) {
      rig.weaponMeshes.grenade.visible = weapon === 'grenade';
    } else if (weapon === 'grenade') {
      rig.weaponMeshes.throwable.visible = true;
    }
    if (rig.weaponMuzzleFlash) {
      if (weapon === 'shotgun') {
        rig.weaponMuzzleFlash.position.set(13.0, 0.96, 0);
      } else if (weapon === 'smg') {
        rig.weaponMuzzleFlash.position.set(10.8, 0.72, 0);
      } else {
        rig.weaponMuzzleFlash.position.set(5.85, 0.85, 0);
      }
    }
  }

  public resolveCharacterPalette(variant: CharacterSpriteVariant): { shirt: number; pants: number } {
    const v = resolveCharacterVariation(0, variant, variant === 'boss_rathnavel');
    return { shirt: v.shirtInt, pants: v.pantsInt };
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
    for (const tex of this.textures) tex.dispose();
    this.faceMatCache.clear();
    this.skinMatCache.clear();
    this.hairMatCache.clear();
    this.plateMatCache.clear();
  }
}
