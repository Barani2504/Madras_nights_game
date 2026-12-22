import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { MADRAS_ASSET_CATALOG, normalizeAssetId } from './assetCatalog';
import { isCustomTwoWheelerAsset } from './customAssetMapping';
import type { GlbHumanoidBoneSet } from './threeModels';

export type ModelCategory =
  | 'character'
  | 'vehicle'
  | 'landmark'
  | 'weapon'
  | 'building'
  | 'infrastructure'
  | 'railway'
  | 'prop';

export interface ModelManifestEntry {
  id: string;
  category?: ModelCategory;
  url: string;
  scale?: number;
  lod1Url?: string;
  lod2Url?: string;
  lodDistances?: [number, number, number];
  targetTriangles?: { lod0: number; lod1: number; lod2: number };
  license?: string;
  author?: string;
  sourceUrl?: string;
  sha256?: string | null;
  /** Optional real-world dimensions emitted by custom_manifest.json (meters). */
  dimensionsMeters?: { width: number; height: number; length: number };
  /** Must be true to attempt network fetch; keeps offline mode 100% free of 404 console spam. */
  available?: boolean;
}

export interface ModelManifest {
  version: number;
  unitsPerMeter: number;
  orientation?: string;
  assets: Record<string, ModelManifestEntry>;
}

export interface CachedGlbAsset {
  lod0: THREE.Group;
  lod1: THREE.Group | null;
  lod2: THREE.Group | null;
  animations: THREE.AnimationClip[];
  isSkinned: boolean;
  lodDistances: [number, number, number];
  category?: ModelCategory;
}

export interface GlbVehicleBindings {
  wheels: THREE.Object3D[];
  frontWheelPivots: THREE.Group[];
  headlightMats: THREE.MeshStandardMaterial[];
  brakeLightMats: THREE.MeshStandardMaterial[];
  indicatorMats: THREE.MeshStandardMaterial[];
  sirenRedMats: THREE.MeshStandardMaterial[];
  sirenBlueMats: THREE.MeshStandardMaterial[];
  glassMats: THREE.MeshPhysicalMaterial[];
  chassisMats: THREE.MeshPhysicalMaterial[];
  bounds?: THREE.Box3;
}

export interface GlbCharacterVariantOptions {
  shirtHex?: number;
  pantsHex?: number;
  skinHex?: number;
  hairHex?: number;
  accentHex?: number;
  heightScale?: number;
}

export interface GlbCharacterBindings {
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer | null;
  clips: THREE.AnimationClip[];
  weaponSocket: THREE.Object3D | null;
  headBone: THREE.Object3D | null;
}

/**
 * Node names preserved when replacing procedural geometry with a loaded GLB so gameplay
 * attachments (contact shadow, headlights, weapon socket, selection ring, umbrella) keep working.
 */
const PRESERVED_ATTACHMENT_NAMES = new Set([
  'contact_shadow',
  'gameplay_ring',
  'weapon_socket',
  'umbrella_group',
  'headlight_cones',
  'siren_lightbar',
  'boat_wake',
  'body_pivot',
  'driver_silhouette',
]);

function sanitizeGeometryNormals(geometry: THREE.BufferGeometry): void {
  const posAttr = geometry.attributes.position as THREE.BufferAttribute | undefined;
  if (!posAttr) return;
  let nrmAttr = geometry.attributes.normal as THREE.BufferAttribute | undefined;
  if (!nrmAttr) {
    geometry.computeVertexNormals();
    nrmAttr = geometry.attributes.normal as THREE.BufferAttribute | undefined;
    if (!nrmAttr) return;
  }
  const arr = nrmAttr.array as Float32Array | undefined;
  if (!arr || typeof nrmAttr.getX !== 'function') return;
  let repaired = false;
  for (let i = 0; i < nrmAttr.count; i++) {
    const x = nrmAttr.getX(i);
    const y = nrmAttr.getY(i);
    const z = nrmAttr.getZ(i);
    const lenSq = x * x + y * y + z * z;
    if (!Number.isFinite(lenSq) || lenSq < 1e-4) {
      nrmAttr.setXYZ(i, 0, 1, 0);
      repaired = true;
    }
  }
  if (repaired) {
    nrmAttr.needsUpdate = true;
  }
}

export function normalizeGlbMaterials(
  root: THREE.Object3D,
  isSecondaryLod = false,
  options?: { isBuilding?: boolean }
): boolean {
  let hasSkinned = false;
  const isBuildingAsset = Boolean(options?.isBuilding);
  root.traverse((obj) => {
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
      hasSkinned = true;
      obj.frustumCulled = false;
    }
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) {
        sanitizeGeometryNormals(mesh.geometry);
      }
      const lowerName = (mesh.name || '').toLowerCase();
      const isMinorPart =
        isSecondaryLod ||
        lowerName.includes('glass') ||
        lowerName.includes('windshield') ||
        lowerName.includes('window') ||
        lowerName.includes('interior') ||
        lowerName.includes('siren') ||
        lowerName.includes('headlight') ||
        lowerName.includes('brakelight');
      mesh.castShadow = !isMinorPart;
      mesh.receiveShadow = true;

      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const nextMats = mats.slice();
      let swappedAny = false;
      for (let mi = 0; mi < mats.length; mi++) {
        let mat = mats[mi];
        if (!mat) continue;
        let std = mat as THREE.MeshStandardMaterial;
        const mname = (std.name || '').toLowerCase();
        const isGlass = /glass|window|windshield|visor/.test(mname);
        const isFoliage = /leaf|leaves|foliage|palm|frond|bush|tree|grass|plant/.test(mname) || /leaf|foliage|palm|frond/.test(lowerName);
        const isDecalOrUi = /decal|logo|sign|banner|ui|poster|atlas|label/.test(mname) || /decal|logo|sign|banner/.test(lowerName);
        const isTilingMat = /brick|asphalt|road|wall|ground|track|ballast|sleeper|rail|roof|stone|facade|tile|concrete|plaster|wood|sand/.test(mname);
        const isLampGlow = /lamp|light_glow|emissive_light/.test(mname);
        const isMatteTrim = /interior|seat|roof_light_bar|frame|tyre|tire|rubber/.test(mname);
        const isArchFace = isBuildingAsset || /wall|facade|plaster|brick|concrete|stone|roof|temple|shutter|gopuram/.test(mname);

        // Texture colorSpace hardening: sRGB for color/emissive, Linear (NoColorSpace) for data maps
        if (std.map) std.map.colorSpace = THREE.SRGBColorSpace;
        if (std.emissiveMap) std.emissiveMap.colorSpace = THREE.SRGBColorSpace;
        if (std.normalMap) std.normalMap.colorSpace = THREE.NoColorSpace;
        if (std.roughnessMap) std.roughnessMap.colorSpace = THREE.NoColorSpace;
        if (std.metalnessMap) std.metalnessMap.colorSpace = THREE.NoColorSpace;
        if (std.aoMap) std.aoMap.colorSpace = THREE.NoColorSpace;

        // Texture wrapping: ClampToEdge for decals/UI/logos/atlases; RepeatWrapping only for tiling mats
        const texList = [std.map, std.emissiveMap, std.normalMap, std.roughnessMap, std.metalnessMap, std.aoMap];
        for (const tex of texList) {
          if (!tex) continue;
          if (isDecalOrUi) {
            tex.wrapS = THREE.ClampToEdgeWrapping;
            tex.wrapT = THREE.ClampToEdgeWrapping;
            tex.needsUpdate = true;
          } else if (isTilingMat) {
            tex.wrapS = THREE.RepeatWrapping;
            tex.wrapT = THREE.RepeatWrapping;
            tex.needsUpdate = true;
          }
        }

        // Physical PBR range guards
        if (!std.metalnessMap && !std.roughnessMap && std.metalness >= 0.96 && std.roughness >= 0.96) {
          const isMetal = /chrome|metal|steel|iron|silver|rim|brake|exhaust|alloy|rail|gun|blade|sword|dagger/.test(mname);
          std.metalness = isMetal ? 0.78 : 0.08;
          std.roughness = isMetal ? 0.34 : 0.68;
        }
        if (typeof std.roughness === 'number') {
          const minR = isGlass ? 0.08 : isMatteTrim ? 0.55 : 0.10;
          std.roughness = Math.max(minR, Number.isFinite(std.roughness) ? std.roughness : 0.45);
        }
        if (typeof std.metalness === 'number') {
          const maxM = isMatteTrim ? 0.30 : 0.92;
          std.metalness = Math.min(maxM, Math.max(0, Number.isFinite(std.metalness) ? std.metalness : 0.1));
        }

        // Glass handling: preserve/upgrade KHR_materials_transmission or marinaGlass tag -> MeshPhysicalMaterial
        const gltfTrans = (std.userData as { gltfExtensions?: { KHR_materials_transmission?: { transmissionFactor?: number } }; marinaGlass?: boolean } | undefined)
          ?.gltfExtensions?.KHR_materials_transmission;
        const marinaGlassTagged = Boolean((std.userData as { marinaGlass?: boolean } | undefined)?.marinaGlass);
        const hasTransmission =
          marinaGlassTagged ||
          Boolean(gltfTrans) ||
          ((std as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial &&
            (std as THREE.MeshPhysicalMaterial).transmission > 0.01);

        if (isGlass || marinaGlassTagged) {
          if (hasTransmission) {
            const phys = (std as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial
              ? (std as THREE.MeshPhysicalMaterial)
              : new THREE.MeshPhysicalMaterial({
                  name: std.name,
                  color: std.color.clone(),
                  map: std.map,
                  roughness: Math.max(0.06, std.roughness),
                  metalness: Math.min(0.15, std.metalness),
                  normalMap: std.normalMap,
                });
            const tf = gltfTrans?.transmissionFactor;
            phys.transmission = marinaGlassTagged
              ? 0.85
              : Math.max(0.5, typeof tf === 'number' ? tf : phys.transmission || 0.78);
            if (marinaGlassTagged) {
              phys.roughness = 0.06;
              phys.thickness = 0.04;
            }
            phys.ior = phys.ior > 1.0 ? phys.ior : 1.5;
            phys.thickness = phys.thickness > 0 ? phys.thickness : 0.12;
            phys.depthWrite = false;
            phys.depthTest = true;
            phys.transparent = true;
            phys.opacity = Math.min(0.85, Math.max(0.28, Number.isFinite(phys.opacity) ? phys.opacity : 0.55));
            if (phys !== std) {
              nextMats[mi] = phys;
              std = phys;
              mat = phys;
              swappedAny = true;
            }
            mesh.renderOrder = Math.max(mesh.renderOrder, 3);
          } else {
            std.transparent = true;
            std.opacity = Math.min(0.55, Math.max(0.22, Number.isFinite(std.opacity) ? std.opacity : 0.38));
            std.depthWrite = false;
            std.depthTest = true;
            std.alphaTest = 0;
            mesh.renderOrder = Math.max(mesh.renderOrder, 3);
          }
        } else if (std.alphaTest >= 0.45 && !std.transparent) {
          // Cutout MASK materials (decals, logos, banners, grilles)
          std.alphaTest = 0.5;
          std.depthWrite = true;
          std.depthTest = true;
        } else if (std.transparent && !isLampGlow && !isDecalOrUi && !isFoliage && (std.opacity >= 0.95 || isMatteTrim)) {
          // Strip spurious alpha blending on solid opaque interior / trim / body parts
          std.transparent = false;
          std.opacity = 1.0;
          std.depthWrite = true;
          std.depthTest = true;
        } else if (std.transparent || isFoliage) {
          // Alpha-blended / cutout transparency hardening
          std.transparent = true;
          std.depthWrite = false;
          std.depthTest = true;
          std.alphaTest = isFoliage ? 0.5 : 0.01;
          const desiredOrder = isFoliage ? 1 : isDecalOrUi ? 2 : isLampGlow ? 4 : 3;
          mesh.renderOrder = Math.max(mesh.renderOrder, desiredOrder);
        } else {
          // Strictly opaque materials write & test depth
          std.depthWrite = true;
          std.depthTest = true;
        }

        // Prevent coplanar z-fighting ONLY on road decals/markings (not every building wall)
        if (isDecalOrUi) {
          std.polygonOffset = true;
          std.polygonOffsetFactor = -1;
          std.polygonOffsetUnits = -1;
        } else if (isArchFace) {
          std.polygonOffset = false;
        }

        if (typeof std.envMapIntensity === 'number') {
          std.envMapIntensity = isGlass ? 1.15 : isMatteTrim ? 0.55 : 0.78;
        }
      }
      if (swappedAny) {
        mesh.material = Array.isArray(mesh.material) ? nextMats : nextMats[0];
      }
    }
  });
  return hasSkinned;
}

/**
 * Hides or removes procedural body meshes on a rig while keeping gameplay attachments intact.
 * Ensures a loaded GLB NEVER renders simultaneously with the procedural fallback geometry.
 */
export function hideProceduralMeshesOnRig(rig: {
  group: THREE.Group;
  bodyPivot?: THREE.Group;
  bodyGroup?: THREE.Group;
  proceduralRoot?: THREE.Group;
  wheels?: THREE.Object3D[];
}): void {
  if (rig.proceduralRoot) {
    rig.proceduralRoot.visible = false;
    rig.proceduralRoot.parent?.remove(rig.proceduralRoot);
  }

  const hideSubtree = (container: THREE.Object3D) => {
    for (let i = container.children.length - 1; i >= 0; i--) {
      const child = container.children[i];
      if (PRESERVED_ATTACHMENT_NAMES.has(child.name)) continue;
      if (child.name.startsWith('glb_')) continue;
      if (child.userData?.keepOnGlbReplace) continue;
      child.visible = false;
      container.remove(child);
    }
  };

  if (rig.bodyPivot) {
    hideSubtree(rig.bodyPivot);
    // Explicitly strip old procedural wheel steerPivots even when proceduralRoot was removed
    if (Array.isArray(rig.wheels)) {
      for (let i = 0; i < rig.wheels.length; i++) {
        const w = rig.wheels[i];
        const steerPivot = w.parent;
        if (
          steerPivot &&
          steerPivot !== rig.group &&
          steerPivot !== rig.bodyPivot &&
          !steerPivot.name.startsWith('glb_') &&
          !steerPivot.userData?.keepOnGlbReplace
        ) {
          steerPivot.visible = false;
          steerPivot.parent?.remove(steerPivot);
        }
      }
    }
    // Also remove any remaining procedural wheels/attachments directly mounted under root group
    for (let i = rig.group.children.length - 1; i >= 0; i--) {
      const child = rig.group.children[i];
      if (child === rig.bodyPivot || PRESERVED_ATTACHMENT_NAMES.has(child.name)) continue;
      if (child.name.startsWith('glb_') || child.userData?.keepOnGlbReplace) continue;
      child.visible = false;
      rig.group.remove(child);
    }
  } else if (!rig.proceduralRoot) {
    if (rig.bodyGroup) {
      hideSubtree(rig.bodyGroup);
    } else {
      hideSubtree(rig.group);
    }
  }
}

/**
 * Scans a cloned vehicle GLB (single Group or multi-level THREE.LOD) for standard Marina Nights
 * functional node names:
 * - Wheels: wheel_FL, wheel_FR, wheel_RL, wheel_RR (extracted ONLY from LOD0 so multi-LOD cars
 *   never duplicate wheels; duplicate wheel nodes on LOD1/LOD2 are stripped cleanly)
 * - Lights: headlight*, brakelight*, indicator* (shared across all LOD levels so brake/turn flares stay synced)
 * - Glass: glass*, windshield* (translucent reflective clearcoat glass)
 * - Paint/chassis: body*, paint*, chassis*, hull* (clearcoat MeshPhysicalMaterial for wet-paint & damage sync)
 */
export function extractVehicleGlbBindings(
  glbRoot: THREE.Object3D,
  suspensionTarget: THREE.Group,
  vehicleRoot: THREE.Group
): GlbVehicleBindings {
  const wheels: THREE.Object3D[] = [];
  const frontWheelPivots: THREE.Group[] = [];
  const headlightMats: THREE.MeshStandardMaterial[] = [];
  const brakeLightMats: THREE.MeshStandardMaterial[] = [];
  const indicatorMats: THREE.MeshStandardMaterial[] = [];
  const sirenRedMats: THREE.MeshStandardMaterial[] = [];
  const sirenBlueMats: THREE.MeshStandardMaterial[] = [];
  const glassMats: THREE.MeshPhysicalMaterial[] = [];
  const chassisMats: THREE.MeshPhysicalMaterial[] = [];

  const isLod = (glbRoot as THREE.LOD).isLOD && (glbRoot as THREE.LOD).levels.length > 0;
  const lodRoots: THREE.Object3D[] = isLod
    ? (glbRoot as THREE.LOD).levels.map((lvl) => lvl.object)
    : [glbRoot];

  const isWheelName = (lower: string): boolean =>
    lower === 'wheel_fl' ||
    lower === 'wheel_fr' ||
    lower === 'wheel_rl' ||
    lower === 'wheel_rr' ||
    lower.startsWith('wheel_front') ||
    lower.startsWith('wheel_rear');

  const wheelNodes: Array<{ node: THREE.Object3D; isFront: boolean; lodRoot: THREE.Object3D }> = [];
  const duplicateLodWheels: THREE.Object3D[] = [];

  // Shared per-vehicle dynamic light/paint materials across LOD0/1/2 so brake lights & paint damage stay 100% synced
  let sharedHeadlightMat: THREE.MeshStandardMaterial | null = null;
  let sharedBrakeMat: THREE.MeshStandardMaterial | null = null;
  let sharedIndicatorLeftMat: THREE.MeshStandardMaterial | null = null;
  let sharedIndicatorRightMat: THREE.MeshStandardMaterial | null = null;
  let sharedSirenRedMat: THREE.MeshStandardMaterial | null = null;
  let sharedSirenBlueMat: THREE.MeshStandardMaterial | null = null;
  let sharedGlassMat: THREE.MeshPhysicalMaterial | null = null;
  const upgradedChassisByUuid = new Map<string, THREE.MeshPhysicalMaterial>();

  for (let lodIdx = 0; lodIdx < lodRoots.length; lodIdx++) {
    const levelRoot = lodRoots[lodIdx];
    levelRoot.traverse((obj) => {
      const lower = obj.name.toLowerCase();

      if (isWheelName(lower)) {
        if (lodIdx === 0) {
          const isFront =
            lower === 'wheel_fl' || lower === 'wheel_fr' || lower.startsWith('wheel_front');
          wheelNodes.push({ node: obj, isFront, lodRoot: levelRoot });
        } else {
          duplicateLodWheels.push(obj);
        }
        return;
      }

      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      if (mats.length === 0 || !mats[0]) return;

      if (lower.includes('headlight')) {
        // Guard against GLBs (e.g. Harley fairing) that bundle a tall clear windshield inside headlight_C
        const geo = mesh.geometry;
        if (geo && !geo.boundingBox) geo.computeBoundingBox();
        const gb = geo?.boundingBox;
        const localMaxDim = gb
          ? Math.max(gb.max.x - gb.min.x, gb.max.y - gb.min.y, gb.max.z - gb.min.z)
          : 0;
        const isBundledWindshield = localMaxDim > 0.28 && lower.includes('headlight_c');
        if (isBundledWindshield) {
          if (!sharedGlassMat) {
            sharedGlassMat = new THREE.MeshPhysicalMaterial({
              color: 0x0f1f2c,
              roughness: 0.08,
              metalness: 0.10,
              clearcoat: 1.0,
              clearcoatRoughness: 0.06,
              transparent: true,
              opacity: 0.36,
              reflectivity: 0.92,
              envMapIntensity: 1.35,
              depthWrite: false,
            });
            glassMats.push(sharedGlassMat);
          }
          mesh.material = sharedGlassMat;
          mesh.renderOrder = 2;
        } else {
          if (!sharedHeadlightMat) {
            const cloned = (mats[0] as THREE.MeshStandardMaterial).clone();
            cloned.emissive = new THREE.Color(0xfff0c4);
            cloned.emissiveIntensity = 1.45;
            sharedHeadlightMat = cloned;
            headlightMats.push(cloned);
          }
          mesh.material = sharedHeadlightMat;
        }
      } else if (lower.includes('brakelight') || lower.includes('taillight')) {
        if (!sharedBrakeMat) {
          const cloned = (mats[0] as THREE.MeshStandardMaterial).clone();
          cloned.emissive = new THREE.Color(0xff1e33);
          cloned.emissiveIntensity = 0.85;
          sharedBrakeMat = cloned;
          brakeLightMats.push(cloned);
        }
        mesh.material = sharedBrakeMat;
      } else if (lower.includes('indicator') || lower.includes('blinker')) {
        const isRight = lower.endsWith('_r') || lower.includes('right');
        if (isRight) {
          if (!sharedIndicatorRightMat) {
            const cloned = (mats[0] as THREE.MeshStandardMaterial).clone();
            cloned.emissive = new THREE.Color(0xff9914);
            cloned.emissiveIntensity = 0.04;
            sharedIndicatorRightMat = cloned;
          }
          mesh.material = sharedIndicatorRightMat;
        } else {
          if (!sharedIndicatorLeftMat) {
            const cloned = (mats[0] as THREE.MeshStandardMaterial).clone();
            cloned.emissive = new THREE.Color(0xff9914);
            cloned.emissiveIntensity = 0.04;
            sharedIndicatorLeftMat = cloned;
          }
          mesh.material = sharedIndicatorLeftMat;
        }
      } else if (lower.includes('siren_red')) {
        if (!sharedSirenRedMat) {
          const cloned = (mats[0] as THREE.MeshStandardMaterial).clone();
          cloned.emissive = new THREE.Color(0xff1e33);
          cloned.emissiveIntensity = 1.1;
          cloned.roughness = Math.max(0.18, cloned.roughness ?? 0.24);
          cloned.metalness = Math.min(0.35, cloned.metalness ?? 0.15);
          cloned.transparent = false;
          cloned.opacity = 1.0;
          cloned.depthWrite = true;
          sharedSirenRedMat = cloned;
          sirenRedMats.push(cloned);
        }
        mesh.material = sharedSirenRedMat;
      } else if (lower.includes('siren_blue')) {
        if (!sharedSirenBlueMat) {
          const cloned = (mats[0] as THREE.MeshStandardMaterial).clone();
          cloned.emissive = new THREE.Color(0x1e88ff);
          cloned.emissiveIntensity = 1.1;
          cloned.roughness = Math.max(0.18, cloned.roughness ?? 0.24);
          cloned.metalness = Math.min(0.35, cloned.metalness ?? 0.15);
          cloned.transparent = false;
          cloned.opacity = 1.0;
          cloned.depthWrite = true;
          sharedSirenBlueMat = cloned;
          sirenBlueMats.push(cloned);
        }
        mesh.material = sharedSirenBlueMat;
      } else if (lower.includes('glass') || lower.includes('windshield') || lower.includes('window')) {
        if (!sharedGlassMat) {
          sharedGlassMat = new THREE.MeshPhysicalMaterial({
            color: 0x0f1f2c,
            roughness: 0.08,
            metalness: 0.10,
            clearcoat: 1.0,
            clearcoatRoughness: 0.06,
            transparent: true,
            opacity: 0.38,
            reflectivity: 0.92,
            envMapIntensity: 1.65,
            depthWrite: false,
          });
          glassMats.push(sharedGlassMat);
        }
        mesh.material = sharedGlassMat;
        mesh.renderOrder = 2;
      } else if (
        lower.includes('body') ||
        lower.includes('chassis') ||
        lower.includes('paint') ||
        lower.includes('hull')
      ) {
        // Preserve multi-material primitives & embedded textures while upgrading painted chassis
        // materials to clearcoat MeshPhysicalMaterial for wet-monsoon & damage sync!
        const nextMats = mats.map((m, mIdx) => {
          const std = m as THREE.MeshStandardMaterial;
          const mName = (std.name || '').toLowerCase();
          if (mName.includes('glass') || mName.includes('window')) {
            return m;
          }
          const isOpaqueTrim =
            mName.includes('interior') ||
            mName.includes('roof_light_bar') ||
            mName.includes('seat') ||
            mName.includes('frame');
          const isPrimaryPaint =
            mName.includes('body_paint') ||
            mName.includes('carpaint') ||
            mName === 'body' ||
            mName === 'main_color' ||
            (mIdx === 0 &&
              !isOpaqueTrim &&
              !mName.includes('chrome') &&
              !mName.includes('dark') &&
              !mName.includes('siren') &&
              !mName.includes('secondary') &&
              !mName.includes('tyre') &&
              !mName.includes('tire') &&
              !mName.includes('rubber'));
          if (isPrimaryPaint || std.map) {
            let phys = upgradedChassisByUuid.get(std.uuid);
            if (!phys) {
              const safeRoughness = isOpaqueTrim
                ? Math.max(0.45, Number.isFinite(std.roughness) ? std.roughness : 0.72)
                : Math.max(0.10, Number.isFinite(std.roughness) ? std.roughness : 0.30);
              const safeMetalness = isOpaqueTrim
                ? Math.min(0.35, Math.max(0, Number.isFinite(std.metalness) ? std.metalness : 0.14))
                : Math.min(0.88, Math.max(0, Number.isFinite(std.metalness) ? std.metalness : 0.24));
              phys = new THREE.MeshPhysicalMaterial({
                name: std.name,
                color: std.color ? std.color.clone() : new THREE.Color(0xd8d2c6),
                map: std.map ?? null,
                normalMap: std.normalMap ?? null,
                roughnessMap: std.roughnessMap ?? null,
                metalnessMap: std.metalnessMap ?? null,
                emissive: isOpaqueTrim
                  ? new THREE.Color(0x000000)
                  : std.emissive
                    ? std.emissive.clone()
                    : new THREE.Color(0x000000),
                emissiveMap: isOpaqueTrim ? null : std.emissiveMap ?? null,
                emissiveIntensity: isOpaqueTrim ? 0 : std.emissiveIntensity ?? 1.0,
                roughness: safeRoughness,
                metalness: safeMetalness,
                clearcoat: isPrimaryPaint ? 0.78 : isOpaqueTrim ? 0.0 : 0.32,
                clearcoatRoughness: 0.12,
                envMapIntensity: isOpaqueTrim ? 0.55 : 0.95,
                side: std.side,
                alphaTest: std.alphaTest,
                transparent: isOpaqueTrim ? false : std.transparent,
                opacity: isOpaqueTrim ? 1.0 : std.opacity,
              });
              upgradedChassisByUuid.set(std.uuid, phys);
              if (isPrimaryPaint) {
                chassisMats.unshift(phys);
              } else {
                chassisMats.push(phys);
              }
            }
            return phys;
          }
          return m;
        });
        mesh.material = Array.isArray(mesh.material) ? nextMats : nextMats[0];
      }
    });
  }

  if (sharedIndicatorLeftMat) indicatorMats.push(sharedIndicatorLeftMat);
  if (sharedIndicatorRightMat) indicatorMats.push(sharedIndicatorRightMat);

  // Strip duplicate wheel meshes from LOD1/LOD2 so only the single functional LOD0 wheels render
  for (let i = 0; i < duplicateLodWheels.length; i++) {
    duplicateLodWheels[i].parent?.remove(duplicateLodWheels[i]);
  }

  // Temporarily zero suspension target pitch/roll/heave and refresh vehicleRoot.matrixWorld
  // so reparented GLB wheel pivots land cleanly in their true wheel arches even mid-corner!
  const savedSuspPos = suspensionTarget.position.clone();
  const savedSuspRot = suspensionTarget.rotation.clone();
  suspensionTarget.position.set(0, 0, 0);
  suspensionTarget.rotation.set(0, 0, 0);

  // Mount GLB chassis under suspension bodyPivot so vehicleRig.ts pitch/roll/heave drives it
  suspensionTarget.add(glbRoot);

  // Reparent LOD0 wheel nodes onto vehicleRoot (outside bodyPivot) so tires stay planted on asphalt,
  // spin cleanly around local Z axle (`wheel.rotation.z -= deltaSpin`), and front wheels steer cleanly around Y!
  vehicleRoot.updateMatrixWorld(true);
  const invRootMat = new THREE.Matrix4().copy(vehicleRoot.matrixWorld).invert();
  const relPos = new THREE.Vector3();
  const boxCenterRel = new THREE.Vector3();
  const wheelBox = new THREE.Box3();
  const tempChildBox = new THREE.Box3();
  const relMat = new THREE.Matrix4();
  const worldScale = new THREE.Vector3();

  const computeRelativeBox = (
    obj: THREE.Object3D,
    invMat: THREE.Matrix4,
    target: THREE.Box3
  ): boolean => {
    target.makeEmpty();
    obj.traverse((child) => {
      if ((child as THREE.Mesh).isMesh && child.visible && child.name !== 'contact_shadow') {
        const mesh = child as THREE.Mesh;
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        if (mesh.geometry.boundingBox) {
          relMat.multiplyMatrices(invMat, mesh.matrixWorld);
          tempChildBox.copy(mesh.geometry.boundingBox).applyMatrix4(relMat);
          target.union(tempChildBox);
        }
      }
    });
    return !target.isEmpty();
  };

  for (const { node, isFront } of wheelNodes) {
    node.updateMatrixWorld(true);
    node.getWorldPosition(relPos).applyMatrix4(invRootMat);
    node.getWorldScale(worldScale);
    const hasValidBox = computeRelativeBox(node, invRootMat, wheelBox);
    if (hasValidBox) {
      wheelBox.getCenter(boxCenterRel);
    } else {
      boxCenterRel.copy(relPos);
    }

    // Measure wheel radius in vehicleRoot space (or use grounded center height Y)
    let wheelRadius = Math.max(2.6, boxCenterRel.y);
    if (hasValidBox) {
      const halfH = (wheelBox.max.y - wheelBox.min.y) * 0.5;
      if (halfH > 1.5) wheelRadius = halfH;
    }

    const steerPivot = new THREE.Group();
    steerPivot.name = `glb_wheel_pivot_${node.name}`;
    steerPivot.position.copy(boxCenterRel);
    steerPivot.userData.wheelSide = boxCenterRel.z > 1.0 ? 1 : boxCenterRel.z < -1.0 ? -1 : 0;
    steerPivot.userData.baseY = boxCenterRel.y;

    const spinPivot = new THREE.Group();
    spinPivot.name = `glb_wheel_spin_${node.name}`;
    spinPivot.userData.isFront = isFront;
    spinPivot.userData.wheelRadius = wheelRadius;

    node.parent?.remove(node);
    node.position.copy(relPos).sub(boxCenterRel);
    // Preserve the +90 deg Y rotation that maps GLB X-axle onto Marina Nights Z-axle + 13.5 wu/m scale!
    node.rotation.set(0, Math.PI / 2, 0);
    node.scale.copy(worldScale);

    spinPivot.add(node);
    steerPivot.add(spinPivot);
    vehicleRoot.add(steerPivot);

    wheels.push(spinPivot);
    if (isFront) {
      frontWheelPivots.push(steerPivot);
    }
  }

  // Snap lowest tire/chassis vertex dead flush to Y = 0 in vehicleRoot space so zero cars/bikes sink into asphalt
  vehicleRoot.updateMatrixWorld(true);
  const invVehRoot = new THREE.Matrix4().copy(vehicleRoot.matrixWorld).invert();
  const minRelYBox = new THREE.Box3();
  let lowestY = Infinity;
  const checkObjectMinY = (obj: THREE.Object3D): void => {
    if (computeRelativeBox(obj, invVehRoot, minRelYBox)) {
      if (minRelYBox.min.y < lowestY) lowestY = minRelYBox.min.y;
    }
  };
  checkObjectMinY(glbRoot);
  for (let i = 0; i < wheels.length; i++) {
    const steerPivot = wheels[i].parent;
    if (steerPivot) checkObjectMinY(steerPivot);
  }
  if (Number.isFinite(lowestY) && Math.abs(lowestY) > 0.25) {
    glbRoot.position.y -= lowestY;
    for (let i = 0; i < wheels.length; i++) {
      const steerPivot = wheels[i].parent;
      if (steerPivot) {
        steerPivot.position.y -= lowestY;
        if (typeof steerPivot.userData.baseY === 'number') {
          steerPivot.userData.baseY -= lowestY;
        }
      }
    }
  }

  // Compute rest-pose bounds directly in vehicleRoot space for contact shadow, headlights & fallback beacons
  vehicleRoot.updateMatrixWorld(true);
  const finalInvVehRoot = new THREE.Matrix4().copy(vehicleRoot.matrixWorld).invert();
  const bounds = new THREE.Box3();
  const partBounds = new THREE.Box3();
  if (computeRelativeBox(glbRoot, finalInvVehRoot, partBounds)) {
    bounds.union(partBounds);
  }
  for (let i = 0; i < wheels.length; i++) {
    const steerPivot = wheels[i].parent;
    if (steerPivot && computeRelativeBox(steerPivot, finalInvVehRoot, partBounds)) {
      bounds.union(partBounds);
    }
  }

  // Restore saved mid-frame suspension offset after rest-pose wheel & ground calibration
  suspensionTarget.position.copy(savedSuspPos);
  suspensionTarget.rotation.copy(savedSuspRot);
  vehicleRoot.updateMatrixWorld(true);

  return {
    wheels,
    frontWheelPivots,
    headlightMats,
    brakeLightMats,
    indicatorMats,
    sirenRedMats,
    sirenBlueMats,
    glassMats,
    chassisMats,
    bounds: bounds.isEmpty() ? undefined : bounds,
  };
}

/**
 * Applies deterministic outfit, skin, hair, and +-6% height scaling overrides to a cloned character GLB.
 */
export function applyCharacterGlbVariant(
  glbRoot: THREE.Object3D,
  opts: GlbCharacterVariantOptions
): { weaponSocket: THREE.Object3D | null; headBone: THREE.Object3D | null } {
  let weaponSocket: THREE.Object3D | null = null;
  let headBone: THREE.Object3D | null = null;

  if (opts.heightScale && Number.isFinite(opts.heightScale)) {
    const clamped = Math.max(0.94, Math.min(1.06, opts.heightScale));
    glbRoot.scale.multiplyScalar(clamped);
  }

  glbRoot.traverse((obj) => {
    const lower = obj.name.toLowerCase();
    if (!weaponSocket && (lower.includes('hand_r') || lower.includes('righthand') || lower === 'weapon_socket')) {
      weaponSocket = obj;
    }
    if (!headBone && (lower === 'head' || lower.includes('head_bone') || lower.includes('mixamorighead'))) {
      headBone = obj;
    }

    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const nextMats = mats.map((m) => {
        if (!m) return m;
        const std = m as THREE.MeshStandardMaterial;
        const mName = (std.name || obj.name).toLowerCase();
        if (opts.shirtHex !== undefined && (mName.includes('shirt') || mName.includes('top') || mName.includes('kurta') || mName.includes('blouse'))) {
          const c = std.clone();
          c.color.setHex(opts.shirtHex);
          c.roughness = Math.max(0.85, c.roughness);
          return c;
        }
        if (opts.pantsHex !== undefined && (mName.includes('pants') || mName.includes('lungi') || mName.includes('veshti') || mName.includes('saree') || mName.includes('trouser'))) {
          const c = std.clone();
          c.color.setHex(opts.pantsHex);
          c.roughness = Math.max(0.86, c.roughness);
          return c;
        }
        if (opts.skinHex !== undefined && (mName.includes('skin') || mName.includes('face') || mName.includes('head'))) {
          const c = std.clone();
          c.color.setHex(opts.skinHex);
          return c;
        }
        if (opts.hairHex !== undefined && mName.includes('hair')) {
          const c = std.clone();
          c.color.setHex(opts.hairHex);
          return c;
        }
        return m;
      });
      mesh.material = Array.isArray(mesh.material) ? nextMats : nextMats[0];
    }
  });

  return { weaponSocket, headBone };
}

/**
 * Extracts standardized humanoid bone maps from a cloned character GLB (including every level
 * of a THREE.LOD hierarchy) so CharacterAnimController can drive real SkinnedMesh bones cleanly.
 */
export function extractGlbHumanoidBoneSets(glbInstance: THREE.Object3D): GlbHumanoidBoneSet[] {
  const roots: THREE.Object3D[] =
    (glbInstance as THREE.LOD).isLOD && (glbInstance as THREE.LOD).levels.length > 0
      ? (glbInstance as THREE.LOD).levels.map((lvl) => lvl.object)
      : [glbInstance];

  const sets: GlbHumanoidBoneSet[] = [];
  for (const root of roots) {
    const set: GlbHumanoidBoneSet = {
      hips: null,
      spine: null,
      chest: null,
      head: null,
      armL: null,
      forearmL: null,
      armR: null,
      forearmR: null,
      handR: null,
      thighL: null,
      shinL: null,
      thighR: null,
      shinR: null,
      hipsRestY: 0.92,
    };
    let foundAny = false;
    root.traverse((obj) => {
      if (!(obj as THREE.Bone).isBone) return;
      const bone = obj as THREE.Bone;
      const name = bone.name.toLowerCase();
      if (name === 'hips' || name.includes('pelvis') || name.includes('mixamorig:hips')) {
        set.hips = bone;
        set.hipsRestY = bone.position.y;
        foundAny = true;
      } else if (name === 'spine' || name === 'mixamorig:spine') {
        set.spine = bone;
        foundAny = true;
      } else if (name === 'chest' || name === 'spine2' || name === 'mixamorig:spine2') {
        set.chest = bone;
        foundAny = true;
      } else if (name === 'head' || name === 'mixamorig:head') {
        set.head = bone;
        foundAny = true;
      } else if (name === 'arm_l' || name === 'upperarm_l' || name === 'mixamorig:leftarm') {
        set.armL = bone;
        bone.rotation.order = 'XYZ';
        foundAny = true;
      } else if (name === 'forearm_l' || name === 'lowerarm_l' || name === 'mixamorig:leftforearm') {
        set.forearmL = bone;
        foundAny = true;
      } else if (name === 'arm_r' || name === 'upperarm_r' || name === 'mixamorig:rightarm') {
        set.armR = bone;
        bone.rotation.order = 'XYZ';
        foundAny = true;
      } else if (name === 'forearm_r' || name === 'lowerarm_r' || name === 'mixamorig:rightforearm') {
        set.forearmR = bone;
        foundAny = true;
      } else if (name === 'hand_r' || name === 'righthand' || name === 'mixamorig:righthand') {
        set.handR = bone;
        foundAny = true;
      } else if (name === 'thigh_l' || name === 'upleg_l' || name === 'mixamorig:leftupleg') {
        set.thighL = bone;
        foundAny = true;
      } else if (name === 'shin_l' || name === 'leg_l' || name === 'mixamorig:leftleg') {
        set.shinL = bone;
        foundAny = true;
      } else if (name === 'thigh_r' || name === 'upleg_r' || name === 'mixamorig:rightupleg') {
        set.thighR = bone;
        foundAny = true;
      } else if (name === 'shin_r' || name === 'leg_r' || name === 'mixamorig:rightleg') {
        set.shinR = bone;
        foundAny = true;
      }
    });
    if (foundAny) {
      sets.push(set);
    }
  }
  return sets;
}

/**
 * Bundled extra character variant GLBs (kept outside the 16-entry canonical manifest so
 * manifest contract tests remain strict while giving civilians, allies, gang enemies, and
 * Boss Rathnavel distinct real 3D character meshes).
 */
export const BUNDLED_CHARACTER_VARIANTS: readonly {
  id: string;
  url: string;
  lod1Url: string;
  scale: number;
  lodDistances: [number, number, number];
}[] = [
  {
    id: 'char_citizen_b',
    url: '/models/variants/char_citizen_b_lod0.glb',
    lod1Url: '/models/variants/char_citizen_b_lod1.glb',
    scale: 13.5,
    lodDistances: [0, 260, 560],
  },
  {
    id: 'char_ally',
    url: '/models/variants/char_ally_lod0.glb',
    lod1Url: '/models/variants/char_ally_lod1.glb',
    scale: 13.5,
    lodDistances: [0, 260, 560],
  },
  {
    id: 'char_enemy_gang',
    url: '/models/variants/char_enemy_gang_lod0.glb',
    lod1Url: '/models/variants/char_enemy_gang_lod1.glb',
    scale: 13.5,
    lodDistances: [0, 260, 560],
  },
  {
    id: 'char_boss_maharaja',
    url: '/models/variants/char_boss_maharaja_lod0.glb',
    lod1Url: '/models/variants/char_boss_maharaja_lod1.glb',
    scale: 13.5,
    lodDistances: [0, 320, 680],
  },
];

/**
 * GLTF/GLB Model Registry with mandatory offline-first procedural fallback,
 * SkeletonUtils skinned cloning, LOD0/LOD1/LOD2 support, and clean mesh replacement.
 *
 * - Never triggers 404 requests unless a manifest entry explicitly sets `available: true`
 *   (or a GLB is registered programmatically via `registerLoadedAsset()`).
 * - When a GLB IS loaded, `resolveSync()` replaces procedural meshes completely while
 *   keeping gameplay attachments (contact shadow, headlights, weapon socket, wheels, suspension).
 */
export interface ModelPipelineStats {
  totalCatalogCount: number;
  availableCount: number;
  loadedCount: number;
  loadedIds: string[];
}

export type RigHotSwapTarget = {
  group: THREE.Group;
  bodyPivot?: THREE.Group;
  bodyGroup?: THREE.Group;
  proceduralRoot?: THREE.Group;
  wheels?: THREE.Object3D[];
  frontWheelPivots?: THREE.Group[];
  chassisMat?: THREE.MeshPhysicalMaterial;
  baseColor?: THREE.Color;
  glassMat?: THREE.MeshPhysicalMaterial;
  brakeLightMat?: THREE.MeshStandardMaterial;
  headlightMat?: THREE.MeshStandardMaterial;
  indicatorLeftMat?: THREE.MeshStandardMaterial;
  indicatorRightMat?: THREE.MeshStandardMaterial;
  sirenRedMat?: THREE.MeshStandardMaterial;
  sirenBlueMat?: THREE.MeshStandardMaterial;
  lightbarRed?: THREE.Mesh;
  lightbarBlue?: THREE.Mesh;
  headlightCones?: THREE.Mesh[];
  driverGroup?: THREE.Group;
  weaponGroup?: THREE.Group;
  glbMixer?: THREE.AnimationMixer | null;
  glbClips?: THREE.AnimationClip[];
  glbRoot?: THREE.Object3D | null;
  glbBoneSets?: GlbHumanoidBoneSet[];
  glbWeaponMount?: THREE.Group | null;
  isGlbReplaced?: boolean;
  isTwoWheeler?: boolean;
  customAssetId?: string;
};

export const FIXED_LIVERY_VEHICLE_IDS = new Set([
  'vehicle_padmini',
  'vehicle_bajaj_auto',
  'vehicle_police_jeep',
  'vehicle_mtc_bus',
  'vehicle_swat_van',
  'vehicle_speedboat',
  'veh_police_cruiser',
  'veh_police_harley',
]);

export class ModelRegistry {
  private readonly loader = new GLTFLoader();
  private readonly cache = new Map<string, CachedGlbAsset>();
  private readonly failedIds = new Set<string>();
  private readonly loadListeners = new Set<(assetId: string) => void>();
  private manifest: ModelManifest = { version: 3, unitsPerMeter: 13.5, assets: {} };
  private customAssets: Record<string, ModelManifestEntry> = {};

  public setManifest(manifest: ModelManifest): void {
    this.manifest = manifest;
  }

  public getManifest(): ModelManifest {
    return this.manifest;
  }

  /** Subscribes to async GLB load completions so live scene rigs can hot-swap without double-rendering. */
  public onAssetLoaded(listener: (assetId: string) => void): () => void {
    this.loadListeners.add(listener);
    return () => {
      this.loadListeners.delete(listener);
    };
  }

  private notifyAssetLoaded(assetId: string): void {
    for (const listener of this.loadListeners) {
      listener(assetId);
    }
  }

  /**
   * Registers an already-constructed or parsed GLB asset directly in cache (useful for
   * streaming, unit tests, and procedural-to-GLB hot-swap verification).
   */
  public registerLoadedAsset(
    assetId: string,
    lod0: THREE.Group,
    options?: {
      lod1?: THREE.Group | null;
      lod2?: THREE.Group | null;
      animations?: THREE.AnimationClip[];
      lodDistances?: [number, number, number];
      category?: ModelCategory;
    }
  ): void {
    const canonicalId = normalizeAssetId(assetId);
    const isSkinned = normalizeGlbMaterials(lod0, false);
    if (options?.lod1) normalizeGlbMaterials(options.lod1, true);
    if (options?.lod2) normalizeGlbMaterials(options.lod2, true);
    this.cache.set(canonicalId, {
      lod0,
      lod1: options?.lod1 ?? null,
      lod2: options?.lod2 ?? null,
      animations: options?.animations ?? [],
      isSkinned,
      lodDistances: options?.lodDistances ?? [0, 340, 740],
      category: options?.category,
    });
    this.failedIds.delete(canonicalId);
    this.notifyAssetLoaded(canonicalId);
  }

  /**
   * Instantiates a properly cloned GLB (using SkeletonUtils.clone for skinned characters
   * and THREE.LOD when LOD1/LOD2 meshes are present).
   */
  private instantiateCachedAsset(assetId: string, asset: CachedGlbAsset): THREE.Object3D {
    const cloneTree = (src: THREE.Group): THREE.Object3D => {
      const cloned = asset.isSkinned ? SkeletonUtils.clone(src) : src.clone(true);
      // GLBs are authored +Z forward, Y-up; Marina Nights internal entity rigs face +X local
      cloned.rotation.y = Math.PI / 2;
      return cloned;
    };

    if (asset.lod1 || asset.lod2) {
      const lod = new THREE.LOD();
      lod.name = `glb_${assetId}_lod`;
      lod.addLevel(cloneTree(asset.lod0), asset.lodDistances[0]);
      if (asset.lod1) {
        lod.addLevel(cloneTree(asset.lod1), asset.lodDistances[1]);
      }
      if (asset.lod2) {
        lod.addLevel(cloneTree(asset.lod2), asset.lodDistances[2]);
      }
      return lod;
    }

    const instance = cloneTree(asset.lod0);
    instance.name = `glb_${assetId}`;
    return instance;
  }

  /**
   * Instantiates a static, non-functional architectural landmark GLB (e.g. Indo-Saracenic dome)
   * with shadow casting/receiving enabled and zero dynamic animation bindings.
   */
  public instantiateStaticLandmark(assetId: string): THREE.Object3D | null {
    const canonicalId = normalizeAssetId(assetId);
    const cached = this.cache.get(canonicalId);
    if (!cached) return null;
    const instance = this.instantiateCachedAsset(canonicalId, cached);
    instance.userData.isStaticLandmark = true;
    return instance;
  }

  /**
   * Instantiates any custom static GLB (landmark, building, bridge, tunnel, railway, or weapon)
   * with optional Y-rotation override (`keepNativeAxis: true` skips the +90 deg vehicle rotation).
   */
  public instantiateStaticObject(
    assetId: string,
    options?: { keepNativeAxis?: boolean; castShadow?: boolean; receiveShadow?: boolean }
  ): THREE.Object3D | null {
    const canonicalId = normalizeAssetId(assetId);
    const cached = this.cache.get(canonicalId);
    if (!cached) return null;

    const cloneTree = (src: THREE.Group): THREE.Object3D => {
      const cloned = cached.isSkinned ? SkeletonUtils.clone(src) : src.clone(true);
      if (!options?.keepNativeAxis) {
        cloned.rotation.y = Math.PI / 2;
      }
      cloned.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          if (options?.castShadow !== undefined) obj.castShadow = options.castShadow;
          if (options?.receiveShadow !== undefined) obj.receiveShadow = options.receiveShadow;
        }
      });
      return cloned;
    };

    if (cached.lod1 || cached.lod2) {
      const lod = new THREE.LOD();
      lod.name = `glb_${canonicalId}_lod`;
      lod.addLevel(cloneTree(cached.lod0), cached.lodDistances[0]);
      if (cached.lod1) lod.addLevel(cloneTree(cached.lod1), cached.lodDistances[1]);
      if (cached.lod2) lod.addLevel(cloneTree(cached.lod2), cached.lodDistances[2]);
      return lod;
    }

    const instance = cloneTree(cached.lod0);
    instance.name = `glb_${canonicalId}`;
    return instance;
  }

  /**
   * Replaces a character rig's procedural weapon mesh slot (`pipe`, `pistol`, `smg`, `shotgun`)
   * with a real 3D GLB weapon while keeping `weaponSlideMesh` / `weaponMuzzleFlash` intact.
   */
  public replaceWeaponSlotWithGlb(
    weaponSlotContainer: THREE.Object3D | undefined,
    assetId: string
  ): boolean {
    if (!weaponSlotContainer) return false;
    if (weaponSlotContainer.userData?.glbWeaponId === assetId) return true;
    const cached = this.cache.get(normalizeAssetId(assetId));
    if (!cached) return false;

    const clone = cached.lod0.clone(true);
    clone.name = `glb_weapon_${assetId}`;
    // Weapon GLBs are authored in 1m = 1u (+X barrel forward, +Y up); cached.lod0 is scaled by 13.5 wu/m!
    // Clear existing procedural children (keep animation reference nodes untouched on rig!)
    for (let i = weaponSlotContainer.children.length - 1; i >= 0; i--) {
      const ch = weaponSlotContainer.children[i];
      ch.visible = false;
      weaponSlotContainer.remove(ch);
    }
    weaponSlotContainer.add(clone);
    weaponSlotContainer.userData.glbWeaponId = assetId;
    return true;
  }

  /**
   * Hot-swaps an already-spawned procedural rig in-place with a cached GLB clone, removing
   * procedural meshes so both NEVER render simultaneously. Returns true if swapped.
   */
  public applyCachedAssetToRig<T extends RigHotSwapTarget>(
    assetId: string,
    rig: T,
    variantOpts?: GlbCharacterVariantOptions
  ): boolean {
    if (rig.isGlbReplaced) return false;
    const canonicalId = normalizeAssetId(assetId);
    const cached = this.cache.get(canonicalId);
    if (!cached) {
      return false;
    }

    // 1. Remove/hide procedural meshes so procedural + GLB NEVER double-render
    hideProceduralMeshesOnRig(rig);

    // 2. Clone GLB (SkeletonUtils.clone for skinned characters, THREE.LOD if multi-LOD)
    const glbInstance = this.instantiateCachedAsset(canonicalId, cached);
    rig.glbRoot = glbInstance;
    rig.isGlbReplaced = true;
    rig.customAssetId = canonicalId;
    if (isCustomTwoWheelerAsset(canonicalId)) {
      rig.isTwoWheeler = true;
    }

    // 3. Rebind gameplay hooks depending on vehicle vs character rig
    if (rig.bodyPivot) {
      // Remove oversized procedural siren lightbar so GLB roofs/motorcycles never get floating neon blocks
      const oldSirenBar = rig.bodyPivot.getObjectByName('siren_lightbar');
      if (oldSirenBar) {
        oldSirenBar.visible = false;
        oldSirenBar.parent?.remove(oldSirenBar);
      }
      rig.lightbarRed = undefined;
      rig.lightbarBlue = undefined;
      rig.sirenRedMat = undefined;
      rig.sirenBlueMat = undefined;

      // Hide blocky procedural driver silhouette on GLB vehicles (keep node for rig/test invariants)
      const procDriver = rig.driverGroup ?? rig.bodyPivot.getObjectByName('driver_silhouette');
      if (procDriver) {
        procDriver.visible = false;
      }

      const bindings = extractVehicleGlbBindings(glbInstance, rig.bodyPivot, rig.group);
      // Always replace rig.wheels / rig.frontWheelPivots (including emptying them to 0 for speedboats!)
      if (Array.isArray(rig.wheels)) {
        rig.wheels.length = 0;
        rig.wheels.push(...bindings.wheels);
      }
      if (Array.isArray(rig.frontWheelPivots)) {
        rig.frontWheelPivots.length = 0;
        rig.frontWheelPivots.push(...bindings.frontWheelPivots);
      }
      if (bindings.chassisMats.length > 0) {
        const primaryPaint = bindings.chassisMats[0];
        const hasTexture = Boolean(primaryPaint.map);
        if (!FIXED_LIVERY_VEHICLE_IDS.has(canonicalId) && !hasTexture && rig.baseColor) {
          primaryPaint.color.copy(rig.baseColor);
        } else if (rig.baseColor) {
          rig.baseColor.copy(primaryPaint.color);
        }
        rig.chassisMat = primaryPaint;
      }
      if (bindings.glassMats.length > 0) {
        rig.glassMat = bindings.glassMats[0];
      }
      if (bindings.brakeLightMats.length > 0) {
        rig.brakeLightMat = bindings.brakeLightMats[0];
      }
      if (bindings.headlightMats.length > 0) {
        rig.headlightMat = bindings.headlightMats[0];
      }
      if (bindings.indicatorMats.length > 0) {
        rig.indicatorLeftMat = bindings.indicatorMats[0];
        rig.indicatorRightMat = bindings.indicatorMats[1] ?? bindings.indicatorMats[0];
      }
      if (bindings.sirenRedMats.length > 0) {
        rig.sirenRedMat = bindings.sirenRedMats[0];
      }
      if (bindings.sirenBlueMats.length > 0) {
        rig.sirenBlueMat = bindings.sirenBlueMats[0];
      }

      const bounds = bindings.bounds;
      const isSingleLamp =
        isCustomTwoWheelerAsset(canonicalId) || canonicalId === 'veh_tuktuk';

      if (bounds && !bounds.isEmpty()) {
        const size = bounds.getSize(new THREE.Vector3());
        const center = bounds.getCenter(new THREE.Vector3());

        // Fit contact shadow strictly to actual GLB footprint (narrow shadow for bikes, full for cars)
        const shadowDisc = rig.group.getObjectByName('contact_shadow');
        if (shadowDisc) {
          shadowDisc.position.set(center.x, 0.28, center.z);
          shadowDisc.scale.set(
            Math.max(12, size.x * 1.16),
            1,
            Math.max(6, size.z * 1.24)
          );
        }

        // Refit headlight cones to the GLB nose, height, and lamp layout (1 centered cone for bikes/tuk-tuk)
        const conesGroup = rig.bodyPivot.getObjectByName('headlight_cones');
        if (conesGroup) {
          const templateCone = conesGroup.children.find(
            (c): c is THREE.Mesh => (c as THREE.Mesh).isMesh
          );
          if (templateCone) {
            const lampX = bounds.max.x - Math.min(2.5, size.x * 0.05);
            const lampY = Math.max(
              5.6,
              bounds.min.y + size.y * (isSingleLamp ? 0.56 : 0.36)
            );
            const offsets = isSingleLamp
              ? [center.z]
              : [center.z + size.z * 0.30, center.z - size.z * 0.30];
            const coneGeo = templateCone.geometry;
            const coneMat = templateCone.material;
            for (let i = conesGroup.children.length - 1; i >= 0; i--) {
              conesGroup.remove(conesGroup.children[i]);
            }
            const nextCones: THREE.Mesh[] = [];
            for (const cz of offsets) {
              const cone = new THREE.Mesh(coneGeo, coneMat);
              cone.position.set(lampX, lampY, cz);
              if (isSingleLamp) {
                cone.scale.set(0.76, 0.22, 0.68);
              } else {
                cone.scale.set(0.88, 0.24, 0.78);
              }
              conesGroup.add(cone);
              nextCones.push(cone);
            }
            if (Array.isArray(rig.headlightCones)) {
              rig.headlightCones.length = 0;
              rig.headlightCones.push(...nextCones);
            }
          }
        }
      }

      // Attach compact flush strobe beacons ONLY when a police GLB genuinely lacks red/blue meshes
      if (canonicalId === 'veh_police_cruiser' || canonicalId === 'veh_police_harley') {
        const isBike = canonicalId === 'veh_police_harley';
        const glbSize = bounds && !bounds.isEmpty() ? bounds.getSize(new THREE.Vector3()) : null;
        const glbCenter = bounds && !bounds.isEmpty() ? bounds.getCenter(new THREE.Vector3()) : null;
        const beaconY =
          bounds && glbSize
            ? isBike
              ? bounds.min.y + glbSize.y * 0.72
              : bounds.max.y + 1.0
            : isBike
              ? 13.5
              : 20.5;
        const beaconX =
          bounds && glbSize && glbCenter
            ? isBike
              ? bounds.min.x + glbSize.x * 0.14
              : glbCenter.x - glbSize.x * 0.06
            : isBike
              ? -10.5
              : -2.5;
        const beaconCenterZ = glbCenter ? glbCenter.z : 0;
        const beaconGeo = new THREE.BoxGeometry(
          isBike ? 1.8 : 3.2,
          isBike ? 1.8 : 1.7,
          isBike ? 1.8 : 4.6
        );
        if (bindings.sirenRedMats.length === 0) {
          const redMat = new THREE.MeshStandardMaterial({
            color: 0xff1e33,
            emissive: 0xff1e33,
            emissiveIntensity: 0,
            roughness: 0.25,
          });
          const redMesh = new THREE.Mesh(beaconGeo, redMat);
          redMesh.name = 'glb_police_siren_red';
          redMesh.position.set(beaconX, beaconY, beaconCenterZ + (isBike ? -1.4 : -2.6));
          rig.bodyPivot.add(redMesh);
          rig.sirenRedMat = redMat;
        }
        if (bindings.sirenBlueMats.length === 0) {
          const blueMat = new THREE.MeshStandardMaterial({
            color: 0x1e88ff,
            emissive: 0x1e88ff,
            emissiveIntensity: 0,
            roughness: 0.25,
          });
          const blueMesh = new THREE.Mesh(beaconGeo, blueMat);
          blueMesh.name = 'glb_police_siren_blue';
          blueMesh.position.set(beaconX, beaconY, beaconCenterZ + (isBike ? 1.4 : 2.6));
          rig.bodyPivot.add(blueMesh);
          rig.sirenBlueMat = blueMat;
        }
      }
    } else if (rig.bodyGroup) {
      rig.bodyGroup.add(glbInstance);
      const { weaponSocket } = variantOpts
        ? applyCharacterGlbVariant(glbInstance, variantOpts)
        : { weaponSocket: null };
      const boneSets = extractGlbHumanoidBoneSets(glbInstance);
      if (boneSets.length > 0) {
        rig.glbBoneSets = boneSets;
      }
      const handTarget = boneSets[0]?.handR ?? weaponSocket;
      if (handTarget && rig.weaponGroup) {
        rig.weaponGroup.parent?.remove(rig.weaponGroup);
        // Counter-scale the 13.5 wu/m GLB scale so procedural weapon meshes keep exact real-world size
        const lod0Root =
          (glbInstance as THREE.LOD).isLOD && (glbInstance as THREE.LOD).levels.length > 0
            ? (glbInstance as THREE.LOD).levels[0].object
            : glbInstance;
        const rootScale = Math.max(0.1, lod0Root.scale.x || 1);
        rig.weaponGroup.scale.setScalar(1 / rootScale);
        rig.weaponGroup.position.set(0, 0, 0);
        if (boneSets.length > 0 && cached.animations.length === 0) {
          // Align weapon +X barrel along hand_r -X axis and +Y sights along hand_r +Z (up when aiming)
          rig.weaponGroup.rotation.set(Math.PI / 2, Math.PI, 0);
        } else {
          rig.weaponGroup.rotation.set(0, 0, 0);
        }
        handTarget.add(rig.weaponGroup);
      }
      if (cached.animations.length > 0) {
        rig.glbMixer = new THREE.AnimationMixer(glbInstance);
        rig.glbClips = cached.animations;
      }
    } else {
      rig.group.add(glbInstance);
    }

    return true;
  }

  /**
   * Synchronously resolves a cached GLB clone if already preloaded, REPLACING the
   * procedural meshes while preserving gameplay attachments. Never renders both at once.
   * When the GLB is absent, returns the procedural fallback untouched.
   */
  public resolveSync<T extends RigHotSwapTarget>(
    assetId: string,
    proceduralFallback: () => T,
    variantOpts?: GlbCharacterVariantOptions
  ): T {
    const rig = proceduralFallback();
    this.applyCachedAssetToRig(assetId, rig, variantOpts);
    return rig;
  }

  private resolveAssetUrl(url: string): string {
    if (!url.startsWith('/')) return url;
    const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? './';
    const normalizedBase = base.endsWith('/') ? base : `${base}/`;
    return `${normalizedBase}${url.slice(1)}`;
  }

  private validateGlbBounds(root: THREE.Object3D, url: string): void {
    const box = new THREE.Box3().setFromObject(root);
    if (box.isEmpty()) {
      console.warn(`[ModelRegistry] Empty bounding box for ${url}`);
      return;
    }
    const size = box.getSize(new THREE.Vector3());
    if (!Number.isFinite(size.x) || !Number.isFinite(size.y) || !Number.isFinite(size.z)) {
      console.warn(`[ModelRegistry] Non-finite bounds detected for ${url}`);
      return;
    }
    const maxDim = Math.max(size.x, size.y, size.z);
    if (maxDim > 8000 || maxDim < 0.05) {
      console.warn(`[ModelRegistry] Unusual scale (${maxDim.toFixed(2)} wu) for ${url}`);
    }
  }

  /**
   * Loads a single GLB URL safely and applies manifest scale + sRGB/linear normalization + AABB validation.
   */
  private async loadSingleGlb(
    url: string,
    scale?: number,
    isSecondaryLod = false,
    isBuilding = false
  ): Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[]; isSkinned: boolean } | null> {
    try {
      const gltf = await this.loader.loadAsync(this.resolveAssetUrl(url));
      const root = gltf.scene;
      if (scale && scale !== 1) {
        root.scale.setScalar(scale);
      }
      const isSkinned = normalizeGlbMaterials(root, isSecondaryLod, { isBuilding });
      this.validateGlbBounds(root, url);
      return { scene: root, animations: gltf.animations ?? [], isSkinned };
    } catch {
      return null;
    }
  }

  /**
   * Attempts to preload a GLB (plus optional LOD1/LOD2) from the manifest.
   * Skips network fetch if `entry.available === false` so offline runs emit zero 404s.
   */
  public async preloadAsset(assetId: string): Promise<boolean> {
    const canonicalId = normalizeAssetId(assetId);
    if (this.cache.has(canonicalId)) return true;
    if (this.failedIds.has(canonicalId)) return false;
    const entry = this.manifest.assets[canonicalId] ?? this.customAssets[canonicalId];
    if (!entry || !entry.url || entry.available === false) {
      this.failedIds.add(canonicalId);
      return false;
    }

    const isBuilding = entry.category === 'building' || entry.category === 'landmark';
    const lod0 = await this.loadSingleGlb(entry.url, entry.scale, false, isBuilding);
    if (!lod0) {
      this.failedIds.add(canonicalId);
      return false;
    }

    const lod1 = entry.lod1Url ? await this.loadSingleGlb(entry.lod1Url, entry.scale, true, isBuilding) : null;
    const lod2 = entry.lod2Url ? await this.loadSingleGlb(entry.lod2Url, entry.scale, true, isBuilding) : null;

    const defaultLodDist: [number, number, number] =
      entry.category === 'landmark' || entry.category === 'building' || entry.category === 'infrastructure' || entry.category === 'railway'
        ? [0, 820, 1900]
        : entry.category === 'vehicle'
          ? [0, 260, 620]
          : [0, 320, 740];

    this.cache.set(canonicalId, {
      lod0: lod0.scene,
      lod1: lod1?.scene ?? null,
      lod2: lod2?.scene ?? null,
      animations: lod0.animations,
      isSkinned: lod0.isSkinned,
      lodDistances: entry.lodDistances ?? defaultLodDist,
      category: entry.category,
    });
    this.notifyAssetLoaded(canonicalId);
    return true;
  }

  /**
   * Loads custom user-contributed GLBs from `models/custom_manifest.json` in throttled batches
   * so gameplay and mobile frames remain responsive while assets stream in.
   */
  public async loadCustomManifestFromUrl(
    customManifestUrl = './models/custom_manifest.json'
  ): Promise<number> {
    if (typeof fetch !== 'function') return 0;
    try {
      const res = await fetch(this.resolveAssetUrl(customManifestUrl));
      if (!res.ok) return 0;
      const parsed = (await res.json()) as ModelManifest;
      if (!parsed || typeof parsed !== 'object' || !parsed.assets) return 0;

      const entries = Object.values(parsed.assets).filter(
        (e) => e && e.available === true && e.category !== 'weapon'
      );
      for (const e of Object.values(parsed.assets)) {
        if (e && e.available === true) {
          this.customAssets[e.id] = e;
        }
      }

      // Priority order:
      // 0 = lightweight drivable vehicles (instant street presence)
      // 1 = hero landmarks, railway, stations, bridges & tunnels
      // 2 = lightweight city buildings, street props & police character
      // 3 = ultra-heavy showcase vehicles (alfa stradale, nmax, harley)
      // 4 = weapons (lowest priority for open-world street roam)
      const HEAVY_VEHICLES = new Set(['veh_alfa_stradale', 'veh_nmax_scooter', 'veh_police_harley']);
      const priority = (entry: { id: string; category?: string }) => {
        if (entry.category === 'vehicle') {
          return HEAVY_VEHICLES.has(entry.id) ? 3 : 0;
        }
        if (entry.category === 'landmark' || entry.category === 'railway' || entry.category === 'infrastructure') {
          return 1;
        }
        if (entry.category === 'building' || entry.category === 'prop' || entry.category === 'character') {
          return 2;
        }
        return 4;
      };
      entries.sort((a, b) => priority(a) - priority(b));

      let loadedCount = 0;
      const BATCH_SIZE = 2;
      for (let i = 0; i < entries.length; i += BATCH_SIZE) {
        const slice = entries.slice(i, i + BATCH_SIZE);
        const results = await Promise.all(slice.map((e) => this.preloadAsset(e.id)));
        for (const ok of results) {
          if (ok) loadedCount++;
        }
        // Yield gently between small batches so driving never hitches during GLB decode/texture upload
        await new Promise<void>((resolve) => setTimeout(resolve, 48));
      }
      return loadedCount;
    } catch {
      return 0;
    }
  }

  public getCustomAssetIds(category?: ModelCategory): string[] {
    return Object.values(this.customAssets)
      .filter((e) => !category || e.category === category)
      .map((e) => e.id);
  }

  /**
   * Loads `models/manifest.json` if present and preloads any entries marked `available: true`.
   * Also kicks off non-blocking loading of `models/custom_manifest.json`.
   */
  public async loadManifestFromUrl(manifestUrl = './models/manifest.json'): Promise<number> {
    if (typeof fetch !== 'function') return 0;
    try {
      const res = await fetch(this.resolveAssetUrl(manifestUrl));
      if (!res.ok) return 0;
      const parsed = (await res.json()) as ModelManifest;
      if (!parsed || typeof parsed !== 'object' || !parsed.assets) return 0;
      this.setManifest(parsed);
      // Start streaming custom hero GLBs (vehicles, landmarks, storefront buildings) immediately in parallel
      // so the player sees Porsche/Police/TukTuk/Shop GLBs right away without waiting for all legacy assets!
      const customPromise = this.loadCustomManifestFromUrl('./models/custom_manifest.json');
      let loadedCount = 0;
      for (const entry of Object.values(parsed.assets)) {
        if (entry.available === true) {
          const ok = await this.preloadAsset(entry.id);
          if (ok) loadedCount++;
        }
      }
      // Also preload bundled extra NPC variant GLBs whenever canonical character models are enabled
      if (parsed.assets.char_madras_citizen?.available === true) {
        for (const variant of BUNDLED_CHARACTER_VARIANTS) {
          if (this.cache.has(variant.id) || this.failedIds.has(variant.id)) continue;
          const lod0 = await this.loadSingleGlb(variant.url, variant.scale);
          if (!lod0) {
            this.failedIds.add(variant.id);
            continue;
          }
          const lod1 = await this.loadSingleGlb(variant.lod1Url, variant.scale, true);
          this.cache.set(variant.id, {
            lod0: lod0.scene,
            lod1: lod1?.scene ?? null,
            lod2: null,
            animations: lod0.animations,
            isSkinned: lod0.isSkinned,
            lodDistances: variant.lodDistances,
            category: 'character',
          });
          this.notifyAssetLoaded(variant.id);
          loadedCount++;
        }
      }
      loadedCount += await customPromise;
      return loadedCount;
    } catch {
      return 0;
    }
  }

  public hasLoaded(assetId: string): boolean {
    return this.cache.has(normalizeAssetId(assetId));
  }

  public getCachedAsset(assetId: string): CachedGlbAsset | undefined {
    return this.cache.get(normalizeAssetId(assetId));
  }

  public getManifestEntry(assetId: string): ModelManifestEntry | undefined {
    const canonicalId = normalizeAssetId(assetId);
    return this.manifest.assets[canonicalId] ?? this.customAssets[canonicalId];
  }

  public getPipelineStats(): ModelPipelineStats {
    let availableCount = 0;
    for (const entry of Object.values(this.manifest.assets)) {
      if (entry.available === true) availableCount++;
    }
    return {
      totalCatalogCount: MADRAS_ASSET_CATALOG.length,
      availableCount,
      loadedCount: this.cache.size,
      loadedIds: Array.from(this.cache.keys()),
    };
  }

  public dispose(): void {
    const disposeGroup = (root: THREE.Group | null) => {
      if (!root) return;
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.geometry?.dispose();
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const mat of mats) mat?.dispose();
        }
      });
    };
    for (const asset of this.cache.values()) {
      disposeGroup(asset.lod0);
      disposeGroup(asset.lod1);
      disposeGroup(asset.lod2);
    }
    this.cache.clear();
    this.failedIds.clear();
    this.loadListeners.clear();
  }
}
