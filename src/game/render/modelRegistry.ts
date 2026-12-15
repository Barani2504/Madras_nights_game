import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { MADRAS_ASSET_CATALOG, normalizeAssetId } from './assetCatalog';
import type { GlbHumanoidBoneSet } from './threeModels';

export type ModelCategory = 'character' | 'vehicle' | 'landmark';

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
  glassMats: THREE.MeshPhysicalMaterial[];
  chassisMats: THREE.MeshStandardMaterial[];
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

function normalizeGlbMaterials(root: THREE.Object3D): boolean {
  let hasSkinned = false;
  root.traverse((obj) => {
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
      hasSkinned = true;
    }
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (!mat) continue;
        const std = mat as THREE.MeshStandardMaterial;
        if (std.map) std.map.colorSpace = THREE.SRGBColorSpace;
        if (std.emissiveMap) std.emissiveMap.colorSpace = THREE.SRGBColorSpace;
        if (std.normalMap) std.normalMap.colorSpace = THREE.NoColorSpace;
        if (std.roughnessMap) std.roughnessMap.colorSpace = THREE.NoColorSpace;
        if (std.metalnessMap) std.metalnessMap.colorSpace = THREE.NoColorSpace;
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
    return;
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
    // Also remove procedural wheels directly mounted under root group
    for (let i = rig.group.children.length - 1; i >= 0; i--) {
      const child = rig.group.children[i];
      if (child === rig.bodyPivot || PRESERVED_ATTACHMENT_NAMES.has(child.name)) continue;
      if (child.name.startsWith('glb_') || child.userData?.keepOnGlbReplace) continue;
      child.visible = false;
      rig.group.remove(child);
    }
  } else if (rig.bodyGroup) {
    hideSubtree(rig.bodyGroup);
  } else {
    hideSubtree(rig.group);
  }
}

/**
 * Scans a cloned vehicle GLB for standard Marina Nights node names:
 * - Wheels: wheel_FL, wheel_FR, wheel_RL, wheel_RR (plus generic wheel_front / wheel_rear)
 * - Lights: headlight*, brakelight*, indicator*
 * - Glass: glass*
 * - Paint/chassis: body*, paint*, chassis*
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
  const glassMats: THREE.MeshPhysicalMaterial[] = [];
  const chassisMats: THREE.MeshStandardMaterial[] = [];

  const wheelNodes: Array<{ node: THREE.Object3D; isFront: boolean }> = [];

  glbRoot.traverse((obj) => {
    const lower = obj.name.toLowerCase();

    if (
      lower === 'wheel_fl' ||
      lower === 'wheel_fr' ||
      lower === 'wheel_rl' ||
      lower === 'wheel_rr' ||
      lower.startsWith('wheel_front') ||
      lower.startsWith('wheel_rear')
    ) {
      const isFront =
        lower === 'wheel_fl' || lower === 'wheel_fr' || lower.startsWith('wheel_front');
      wheelNodes.push({ node: obj, isFront });
    }

    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      if (!mat) return;

      if (lower.includes('headlight')) {
        const cloned = (mat as THREE.MeshStandardMaterial).clone();
        cloned.emissive = new THREE.Color(0xfff0c4);
        cloned.emissiveIntensity = 2.2;
        mesh.material = cloned;
        headlightMats.push(cloned);
      } else if (lower.includes('brakelight') || lower.includes('taillight')) {
        const cloned = (mat as THREE.MeshStandardMaterial).clone();
        cloned.emissive = new THREE.Color(0xff1e33);
        cloned.emissiveIntensity = 0.9;
        mesh.material = cloned;
        brakeLightMats.push(cloned);
      } else if (lower.includes('indicator') || lower.includes('blinker')) {
        const cloned = (mat as THREE.MeshStandardMaterial).clone();
        cloned.emissive = new THREE.Color(0xff9914);
        cloned.emissiveIntensity = 0.0;
        mesh.material = cloned;
        indicatorMats.push(cloned);
      } else if (lower.includes('glass') || lower.includes('windshield') || lower.includes('window')) {
        const glass = new THREE.MeshPhysicalMaterial({
          color: 0x0f1f2c,
          roughness: 0.06,
          metalness: 0.08,
          clearcoat: 1.0,
          clearcoatRoughness: 0.04,
          transparent: true,
          opacity: 0.36,
          reflectivity: 0.95,
          envMapIntensity: 2.0,
          depthWrite: false,
        });
        mesh.material = glass;
        mesh.renderOrder = 2;
        glassMats.push(glass);
      } else if (
        lower.includes('body') ||
        lower.includes('chassis') ||
        lower.includes('paint') ||
        lower.includes('hull')
      ) {
        const cloned = (mat as THREE.MeshStandardMaterial).clone();
        mesh.material = cloned;
        chassisMats.push(cloned);
      }
    }
  });

  // Mount GLB chassis under suspension bodyPivot so vehicleRig.ts pitch/roll/heave drives it
  suspensionTarget.add(glbRoot);

  // Reparent wheel nodes onto vehicleRoot (outside bodyPivot) so tires stay planted on asphalt
  // while spinning and front wheels pivot cleanly for steering.
  glbRoot.updateMatrixWorld(true);
  for (const { node, isFront } of wheelNodes) {
    const pos = node.position.clone();
    const steerPivot = new THREE.Group();
    steerPivot.name = `glb_wheel_pivot_${node.name}`;
    steerPivot.position.copy(pos);
    node.parent?.remove(node);
    node.position.set(0, 0, 0);
    steerPivot.add(node);
    vehicleRoot.add(steerPivot);
    wheels.push(node);
    if (isFront) {
      frontWheelPivots.push(steerPivot);
    }
  }

  return {
    wheels,
    frontWheelPivots,
    headlightMats,
    brakeLightMats,
    indicatorMats,
    glassMats,
    chassisMats,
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
    scale: 14.3,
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
  brakeLightMat?: THREE.MeshStandardMaterial;
  headlightMat?: THREE.MeshStandardMaterial;
  indicatorLeftMat?: THREE.MeshStandardMaterial;
  indicatorRightMat?: THREE.MeshStandardMaterial;
  weaponGroup?: THREE.Group;
  glbMixer?: THREE.AnimationMixer | null;
  glbClips?: THREE.AnimationClip[];
  glbRoot?: THREE.Object3D | null;
  glbBoneSets?: GlbHumanoidBoneSet[];
  glbWeaponMount?: THREE.Group | null;
  isGlbReplaced?: boolean;
};

export class ModelRegistry {
  private readonly loader = new GLTFLoader();
  private readonly cache = new Map<string, CachedGlbAsset>();
  private readonly failedIds = new Set<string>();
  private readonly loadListeners = new Set<(assetId: string) => void>();
  private manifest: ModelManifest = { version: 3, unitsPerMeter: 13.5, assets: {} };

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
    const isSkinned = normalizeGlbMaterials(lod0);
    if (options?.lod1) normalizeGlbMaterials(options.lod1);
    if (options?.lod2) normalizeGlbMaterials(options.lod2);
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

    // 3. Rebind gameplay hooks depending on vehicle vs character rig
    if (rig.bodyPivot) {
      const bindings = extractVehicleGlbBindings(glbInstance, rig.bodyPivot, rig.group);
      if (bindings.wheels.length > 0 && Array.isArray(rig.wheels)) {
        rig.wheels.length = 0;
        rig.wheels.push(...bindings.wheels);
      }
      if (bindings.frontWheelPivots.length > 0 && Array.isArray(rig.frontWheelPivots)) {
        rig.frontWheelPivots.length = 0;
        rig.frontWheelPivots.push(...bindings.frontWheelPivots);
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

  /**
   * Loads a single GLB URL safely and applies manifest scale + sRGB/linear normalization.
   */
  private async loadSingleGlb(
    url: string,
    scale?: number
  ): Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[]; isSkinned: boolean } | null> {
    try {
      const gltf = await this.loader.loadAsync(this.resolveAssetUrl(url));
      const root = gltf.scene;
      if (scale && scale !== 1) {
        root.scale.setScalar(scale);
      }
      const isSkinned = normalizeGlbMaterials(root);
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
    const entry = this.manifest.assets[canonicalId];
    if (!entry || !entry.url || entry.available === false) {
      this.failedIds.add(canonicalId);
      return false;
    }

    const lod0 = await this.loadSingleGlb(entry.url, entry.scale);
    if (!lod0) {
      this.failedIds.add(canonicalId);
      return false;
    }

    const lod1 = entry.lod1Url ? await this.loadSingleGlb(entry.lod1Url, entry.scale) : null;
    const lod2 = entry.lod2Url ? await this.loadSingleGlb(entry.lod2Url, entry.scale) : null;

    this.cache.set(canonicalId, {
      lod0: lod0.scene,
      lod1: lod1?.scene ?? null,
      lod2: lod2?.scene ?? null,
      animations: lod0.animations,
      isSkinned: lod0.isSkinned,
      lodDistances: entry.lodDistances ?? [0, 340, 740],
      category: entry.category,
    });
    this.notifyAssetLoaded(canonicalId);
    return true;
  }

  /**
   * Loads `models/manifest.json` if present and preloads any entries marked `available: true`.
   * Silent & zero-crash if offline or if no GLBs have been exported yet.
   */
  public async loadManifestFromUrl(manifestUrl = './models/manifest.json'): Promise<number> {
    if (typeof fetch !== 'function') return 0;
    try {
      const res = await fetch(this.resolveAssetUrl(manifestUrl));
      if (!res.ok) return 0;
      const parsed = (await res.json()) as ModelManifest;
      if (!parsed || typeof parsed !== 'object' || !parsed.assets) return 0;
      this.setManifest(parsed);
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
          const lod1 = await this.loadSingleGlb(variant.lod1Url, variant.scale);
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
