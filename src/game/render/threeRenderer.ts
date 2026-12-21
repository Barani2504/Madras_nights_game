import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { getAccessiblePalette } from '../accessibility';
import type { CharacterSpriteVariant } from '../assets/palette';
import { RenderWorldState, lerp, lerpAngle, normalizeAngle } from '../simTypes';
import type { HidingSpot } from '../systems/hidingPlaces';
import type { TrainSimState } from '../systems/trainSimulation';
import type { BuildingRect, KaiOutfitId, VehicleKind, WeaponId } from '../types';
import {
  BAY_EAST_X,
  BUILDING_GRID,
  CORE_BUILDINGS,
  CORE_PALM_TREES,
  CORE_ROADS,
  CORE_STREET_LAMPS,
  FILM_REELS,
  LANDMARKS,
  LAUNDRY_LINES,
  MARINA_BEACH_SLICE,
  PROCEDURAL_BUILDINGS,
  PROCEDURAL_PALM_TREES,
  PROCEDURAL_ROADS,
  PROCEDURAL_STREET_LAMPS,
  ROADS,
  SEA_START_Y,
  SHOPS,
  STUNT_RAMPS,
  VEHICLE_SPECS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../worldData';
import {
  getGroundHeight,
  getGroundHeightMeters,
  getGroundPitchRoll,
  type GroundPitchRoll,
} from '../world/terrainHeight';
import { WorldChunkRenderer } from '../world/chunkStreamer';
import { Interior3DManager } from '../world/interiors';
import { CORE_CITY_BOUNDS } from '../world/worldCoords';
import { Renderer, ViewportSize } from './renderer';
import {
  buildMadrasArchitecturalDetails,
  MadrasCityAdditions,
  updateMadrasCityAmbient,
} from './cityBuilder';
import {
  detectMobileDevice,
  QualityPresetSpec,
  RenderDebugStats,
  resolveQualityPreset,
} from './qualityPresets';
import { computeDynamicCloudShadow } from '../systems/weatherAtmosphere';
import { SkyAtmosphere } from './skyAtmosphere';
import { Stage4AtmosphereFx } from './stage4AtmosphereFx';
import { computeLunarPosition, SolarPosition } from './solarPosition';
import { worldToMeters } from '../scale';
import { createThreeMaterialLibrary, ThreeMaterialLibrary } from './threeMaterials';
import {
  CharacterRig,
  createCobraStreetlampGeometries,
  createCurvedPalmGeometries,
  LighthouseRig,
  resolveCharacterVariation,
  resolveVehicleArchetype,
  ThreeModelFactory,
  VehicleRig,
} from './threeModels';
import { ModelRegistry } from './modelRegistry';
import { resolveVehicleAssetId } from './assetCatalog';
import {
  resolveCustomVehicleCandidates,
  resolveCustomWeaponAssetId,
  resolveNpcGlbCandidates,
} from './customAssetMapping';
import {
  createCustomWorldController,
  type CustomWorldController,
} from './customWorldBuilder';
import {
  type ChennaiMacroLayerController,
  loadChennaiMacroLayer,
} from './chennaiGeoRenderer';
import {
  ChennaiPlayableController,
  type PlayableChennaiHudState,
  type PlayableChennaiInput,
} from '../world/chennaiPlayableController';
import {
  ALL_CUSTOM_BUILDING_ASSET_IDS,
  resolveBuildingCustomAssignment,
} from '../world/madrasCustomWorld';
import {
  applyProceduralLodToRig,
  createEntityLodCounters,
  evaluateEntityLod,
  recordEntityLod,
  resetEntityLodCounters,
  shouldUpdateEntityAnimation,
} from './entityLod';
import { TextureBudgetManager } from './textureBudget';
import {
  ChaseCameraPose,
  computeChaseCameraPose,
  dampAngle,
  MAX_USER_PITCH_RAD,
  MIN_CAMERA_GROUND_CLEARANCE,
  MIN_USER_PITCH_RAD,
  SHOULDER_OFFSET_WU,
  ViceCameraPreset,
} from './viceCamera';
import {
  CameraJitterVec2,
  CameraLookAheadVec2,
  computeCameraRollLean,
  computeDynamicFov,
  computeImpactShakeOffset,
  computeMovementLookAhead,
  computeOrganicCameraJitter,
  createCameraSpring3D,
  evaluateTitleFlyoverPose,
  ImpactShakeSample,
  resetCameraSpring3D,
  stepCameraSpring3D,
} from './cameraModes';
import {
  CameraPropOccluder,
  CameraVehicleOccluder,
  computeNearLargeObjectAdjust,
  createCameraObstacleResult,
  createNearLargeObjectAdjust,
  resolveCameraObstacles,
  updateSharedCameraDitherUniforms,
} from './cameraOcclusion';
import { CharacterAnimController } from './characterRig';
import {
  buildMadrasStreetLife,
  MadrasStreetLifeRig,
  updateMadrasStreetLife,
} from './madrasStreetLife';
import {
  applyVehicleDamageVisuals,
  applyVehicleWetPaint,
  VehicleSuspensionController,
} from './vehicleRig';
import {
  applyMonsoonSurfaceMaterials,
  computeWetSurfaceParams,
  evaluateGerstnerWave,
  evaluateMonsoonLightning,
} from './waterMonsoon';
import { createModernPostFxPasses, ModernPostFxPasses } from './modernPostFx';
import { EyeAdaptationController } from './postFxUtils';
import { CsmShadowRig } from './csmShadows';
import { MAX_REAL_POINT_LIGHTS, NightCityLightSystem } from './nightLightPool';
import {
  createIrradianceScratch,
  evaluateIrradianceAt,
  MADRAS_IRRADIANCE_ZONES,
} from './irradianceProbes';
import {
  computeStage2AoParams,
  computeWetSsrParams,
  createStage2AoScratch,
  createStage2SsrScratch,
  formatStage2Label,
} from './stage2Params';
import type { Stage2ScreenSpacePass } from './stage2PostFx';
import {
  computeOceanShaderParams,
  computeVolumetricAtmosphereParams,
  computeWindFoliageParams,
  createStage3LightScreenScratch,
  createStage3OceanScratch,
  createStage3VolumetricScratch,
  createStage3WindScratch,
  formatStage3Label,
  projectLightToScreenUv,
} from './stage3Params';
import type { Stage3VolumetricPass } from './stage3AtmospherePostFx';
import { createWindFoliageUniforms, patchWindFoliageMaterial } from './windFoliage';
import {
  computeInteriorParallaxParams,
  computeMicroSurfaceParams,
  createStage4MicroDetailScratch,
  createStage4ParallaxScratch,
  formatStage4Label,
} from './stage4Params';
import { MadrasDecalSystem } from './decalSystem';
import {
  computeStage5FilmicParams,
  createStage5FilmicScratch,
  formatStage5Label,
} from './stage5Params';
import type { Stage5FilmicCameraPass } from './stage5FilmicPostFx';

// Pre-allocated math & camera helpers (zero per-frame GC)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _ndc = new THREE.Vector2();
const _viewProjMat = new THREE.Matrix4();
const _raycaster = new THREE.Raycaster();
const _aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -16);
const _hitPoint = new THREE.Vector3();
const _color = new THREE.Color();
const _dummy = new THREE.Object3D();
const _chasePose: ChaseCameraPose = {
  eyeX: 0,
  eyeY: 32,
  eyeZ: 0,
  targetX: 0,
  targetY: 12,
  targetZ: 0,
  fov: 65,
};
const _obstacleResult = createCameraObstacleResult();
const _nearAdjust = createNearLargeObjectAdjust();
const _camJitter: CameraJitterVec2 = { x: 0, y: 0 };
const _lookAhead: CameraLookAheadVec2 = { x: 0, z: 0 };
const _impactShake: ImpactShakeSample = { x: 0, y: 0, rollRad: 0 };
const _vehOccluderPool: CameraVehicleOccluder[] = Array.from({ length: 24 }, () => ({
  id: 0,
  x: 0,
  y: 0,
  z: 0,
  halfLength: 24,
  halfWidth: 12,
  height: 22,
  yaw: 0,
}));
const _activeVehOccluders: CameraVehicleOccluder[] = [];
const _activePropOccluders: CameraPropOccluder[] = [];
const _pitchRollScratch: GroundPitchRoll = { pitch: 0, roll: 0 };

const MAX_RAIN_STREAKS = 620;
const MAX_PARTICLES = 180;
const MAX_BULLETS = 80;
const MAX_SKIDS = 120;
const MAX_RIPPLES = 36;

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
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
 * Photorealistic 3D Three.js GTA Vice City-style third-person chase renderer.
 * Features procedural tangent normal maps, rainwater puddle roughness maps, animated Gerstner ocean waves,
 * sculpted beveled vehicles with real suspension kinematics & steerable front wheels, organic articulated characters,
 * curved palm fronds, cobra-head streetlamps with wet-asphalt light pools, and GPU HDR Bloom post-processing.
 */
export class ThreeRenderer implements Renderer {
  public readonly kind = 'webgl3d' as const;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  public readonly isSoftwareGl: boolean;
  private readonly materials: ThreeMaterialLibrary;
  private readonly models: ThreeModelFactory;
  private readonly modelRegistry = new ModelRegistry();
  private readonly interiors: Interior3DManager;
  private readonly envRT: THREE.WebGLRenderTarget | null = null;

  // Hardware GPU Post-Processing (Stage 2 GTAO + Wet SSR + Stage 3 VolFog/GodRays + HDR Bloom + AgX + FXAA + Grade)
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private postFx: ModernPostFxPasses | null = null;
  private stage2Pass: Stage2ScreenSpacePass | null = null;
  private stage2Loading = false;
  private stage3Pass: Stage3VolumetricPass | null = null;
  private stage3Loading = false;
  private stage5Pass: Stage5FilmicCameraPass | null = null;
  private stage5Loading = false;
  private lastSceneDepthTex: THREE.DepthTexture | null = null;
  private sceneRenderTarget: THREE.WebGLRenderTarget | null = null;
  private sceneDepthTex: THREE.DepthTexture | null = null;
  private sceneBlitMat: THREE.ShaderMaterial | null = null;
  private sceneBlitQuad: FullScreenQuad | null = null;
  private readonly stage2AoScratch = createStage2AoScratch();
  private readonly stage2SsrScratch = createStage2SsrScratch();
  private readonly stage3VolScratch = createStage3VolumetricScratch();
  private readonly stage3LightScreenScratch = createStage3LightScreenScratch();
  private readonly stage3WindScratch = createStage3WindScratch();
  private readonly stage3OceanScratch = createStage3OceanScratch();
  private readonly stage4ParallaxScratch = createStage4ParallaxScratch();
  private readonly stage4MicroScratch = createStage4MicroDetailScratch();
  private readonly stage5FilmicScratch = createStage5FilmicScratch();
  private readonly windFoliageUniforms = createWindFoliageUniforms();
  private readonly decals: MadrasDecalSystem;
  private readonly chunkStreamer: WorldChunkRenderer;
  private readonly textureBudget: TextureBudgetManager;

  private readonly disposableGeos: THREE.BufferGeometry[] = [];
  private readonly disposableMats: THREE.Material[] = [];

  private viewW = 1280;
  private viewH = 720;
  private disposed = false;

  // Lighting & Physical Atmosphere (Stage 1 + Stage 4 Weather/Clouds/Lightning/Splashes/Mist)
  private readonly skyAtmosphere: SkyAtmosphere;
  private readonly atmosphereFx: Stage4AtmosphereFx;
  private readonly fog: THREE.FogExp2;
  private readonly csmRig: CsmShadowRig;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly ambientFillLight: THREE.AmbientLight;
  private readonly dynamicLights: THREE.PointLight[] = [];
  private readonly nightLights: NightCityLightSystem;
  private readonly irradianceScratch = createIrradianceScratch();
  private readonly eyeAdaptation = new EyeAdaptationController();
  private readonly eyeAdaptReadback = new Uint8Array(16 * 16 * 4);
  private eyeAdaptTarget: THREE.WebGLRenderTarget | null = null;
  private eyeAdaptMat: THREE.ShaderMaterial | null = null;
  private eyeAdaptQuad: FullScreenQuad | null = null;
  private lastSkyTargetExposure = 0.94;
  private madrasCity: MadrasCityAdditions | null = null;
  private customWorld: CustomWorldController | null = null;
  private chennaiMacro: ChennaiMacroLayerController | null = null;
  private chennaiPlayable: ChennaiPlayableController | null = null;
  private chennaiMacroLoadPromise: Promise<boolean> | null = null;
  private chennaiMacroMode = true;
  private chennaiMacroTargetX = 7_090;
  private chennaiMacroTargetZ = 1_820;
  private chennaiMacroDistance = 28;
  private lastPlayableStepAt = 0;
  private lastSceneDrawCalls = 0;
  private lastSceneTriangles = 0;
  private readonly coreStaticChildren: THREE.Object3D[] = [];
  private landmarkDomeGroup: THREE.Group | null = null;
  private readonly coreBuildingUpgradeSlots: Array<{
    b: BuildingRect;
    bIdx: number;
    assetId: string;
    fallbackGroup: THREE.Group;
    replaced: boolean;
  }> = [];
  private activeQuality: QualityPresetSpec;
  private appliedQualityId = '';
  private appliedEffectsMask = -1;
  private appliedEffectsMask2 = -1;
  private baseDpr = 1;
  private smoothFrameMs = 16.67;
  private lastActiveLightCount = 0;
  private lastProbeZoneName = 'OFF';
  private lastWeatherLabel = 'Clear Coast';
  private lastCloudCover = 0;
  private lastWetness = 0;
  private lastWindKmh = 12;
  private lastPlayerX = 0;
  private lastPlayerZ = 0;
  private lastSolar: SolarPosition | null = null;
  private lastFocusX = CORE_CITY_BOUNDS.minX + 520;
  private lastFocusZ = CORE_CITY_BOUNDS.minY + 2680;
  private lastSunDirX = 0.4;
  private lastSunDirY = 0.72;
  private lastSunDirZ = 0.55;
  private lastSunColorHex = 0xffe7c4;
  private lastSunIntensity = 1.55;

  // Static & interactive world refs
  private readonly reelMeshes: Array<{ id: string; mesh: THREE.Mesh; baseY: number }> = [];
  private readonly rampMats: Array<{ id: string; mat: THREE.MeshStandardMaterial }> = [];
  private readonly neonSignMats: Array<{ mat: THREE.MeshStandardMaterial; seed: number }> = [];
  private readonly shopRings: Array<{ mesh: THREE.Mesh; x: number; z: number }> = [];
  private lampPoolMat: THREE.MeshBasicMaterial | null = null;
  private lampLensMat: THREE.MeshStandardMaterial | null = null;
  private lighthouseRig: LighthouseRig | null = null;
  private madrasStreetLife: MadrasStreetLifeRig | null = null;

  // Dynamic entity pools & realism kinematic controllers
  private readonly vehicleRigs = new Map<number, VehicleRig>();
  private readonly vehicleSuspension = new VehicleSuspensionController();
  private readonly vehicleTyreStateScratch: {
    steerAngle?: number;
    handbrakeActive?: boolean;
    tiresPopped?: boolean;
    burnoutSpin?: number;
  } = {};
  private readonly npcRigs = new Map<number, CharacterRig>();
  private readonly npcVariants = new Map<number, CharacterSpriteVariant>();
  private readonly charAnim = new CharacterAnimController();
  private readonly playerRig: CharacterRig;
  private playerOutfitCached: CharacterSpriteVariant = 'kai';
  private readonly entityLodCounters = createEntityLodCounters();
  private renderFrameIndex = 0;
  private unsubscribeModelLoad: (() => void) | null = null;
  private readonly trainsTupleScratch: [
    TrainSimState | null | undefined,
    TrainSimState | null | undefined,
  ] = [null, null];

  private readonly waypointGroup = new THREE.Group();
  private readonly waypointBeamMat: THREE.MeshBasicMaterial;
  private readonly waypointRingMat: THREE.MeshBasicMaterial;
  private readonly waypointRingMesh: THREE.Mesh;

  private readonly hideoutGroup = new THREE.Group();
  private hideoutsBuilt = false;
  private readonly hideoutRings: Array<{
    spot: HidingSpot;
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
  }> = [];

  private readonly bulletPool: THREE.Mesh[] = [];
  private readonly particlePool: THREE.Mesh[] = [];
  private readonly smokePool: THREE.Sprite[] = [];
  private readonly firePool: THREE.Mesh[] = [];
  private readonly thrownPool: THREE.Mesh[] = [];
  private readonly spikePool: THREE.Group[] = [];
  private readonly bodyPool: THREE.Mesh[] = [];
  private readonly skidPool: THREE.Mesh[] = [];
  private readonly ripplePool: THREE.Mesh[] = [];
  private readonly stealthConePool: THREE.Mesh[] = [];
  private readonly sniperBeamPool: THREE.Mesh[] = [];

  // 3D rain curtain around the camera
  private readonly rainLines: THREE.LineSegments;
  private readonly rainPositions: Float32Array;
  private readonly rainMat: THREE.LineBasicMaterial;

  // Third-Person Chase Camera State (Stage 2: Spring Follow + Multi-Occluder Avoidance + Lean)
  private cameraYaw = 0;
  private prevCameraYaw = 0;
  private userOrbitOffset = 0;
  private userPitchOffset = 0;
  private userOrbitHoldTimer = 0;
  private smoothedCollisionT = 1;
  private smoothedSideSlide = 0;
  private smoothedLiftOffset = 0;
  private smoothedNearExtraH = 0;
  private smoothedNearShoulder = 0;
  private smoothedAimBlend = 0;
  private smoothedLookAheadX = 0;
  private smoothedLookAheadZ = 0;
  private smoothedRollLean = 0;
  private readonly eyeSpring = createCameraSpring3D(520, 36, 2820);
  private readonly targetSpring = createCameraSpring3D(520, 14, 2680);
  private currentEye = new THREE.Vector3(520, 36, 2820);
  private currentTarget = new THREE.Vector3(520, 14, 2680);
  private cameraInitialized = false;
  private prevMode: RenderWorldState['mode'] | null = null;
  private lastRenderTime = 0;
  private isMobileDevice = false;
  private autoLagFrameStreak = 0;
  private autoLagThrottled = false;

  constructor(canvas: HTMLCanvasElement, width: number, height: number, dpr: number) {
    this.isSoftwareGl = detectSoftwareWebGL();
    this.isMobileDevice = detectMobileDevice();
    this.baseDpr = Math.max(1, dpr);
    const hwCores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency ?? 4 : 4;
    this.activeQuality = resolveQualityPreset('auto', this.isSoftwareGl, hwCores, undefined, this.isMobileDevice);
    this.viewW = Math.max(320, Math.floor(width));
    this.viewH = Math.max(240, Math.floor(height));

    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: !this.isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch (primaryErr) {
      console.warn('[ThreeRenderer] Primary WebGLRenderer failed, retrying with antialias:false', primaryErr);
      this.renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: false,
        powerPreference: 'default',
      });
    }
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // AgX preserves Contemporary Greater Chennai daylight, coastal highlights, and night signage without crushing blacks
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.setPixelRatio(Math.min(this.baseDpr, this.activeQuality.pixelRatioCap));
    this.renderer.setSize(this.viewW, this.viewH, false);
    this.renderer.shadowMap.enabled = this.activeQuality.shadowsEnabled;
    // Three.js 0.187+: PCFSoftShadowMap was removed; PCFShadowMap is the active filtered shadow map
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2(0x101828, 0.00054);
    this.scene.fog = this.fog;
    this.scene.background = new THREE.Color(0x09101c);

    // Initial studio IBL environment map (isolated in try/catch so GPU quirks never drop 3D mode)
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
      this.scene.environment = this.envRT.texture;
      pmrem.dispose();
    } catch {
      this.envRT = null;
    }

    // Moderate 65 deg vertical FOV, tight 2.0 wu near plane to avoid wall slicing on close pull-in
    this.camera = new THREE.PerspectiveCamera(65, this.viewW / this.viewH, 2.0, 5200);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.materials = createThreeMaterialLibrary(maxAniso);
    this.models = new ThreeModelFactory(this.materials.contactShadowTex, {
      clothNormalMap: this.materials.clothNormalMap,
      carFlakeNormalMap: this.materials.carFlakeNormalMap,
      carWearRoughnessMap: this.materials.carWearRoughnessMap,
      tireTreadNormalMap: this.materials.tireTreadNormalMap,
      createTnNumberPlateTexture: this.materials.createTnNumberPlateTexture,
    });
    // Subscribe for live async GLB hot-swap on already-spawned rigs before starting manifest load
    this.unsubscribeModelLoad = this.modelRegistry.onAssetLoaded((assetId) =>
      this.handleGlbAssetLoaded(assetId)
    );
    // Non-blocking manifest load (offline-safe: skips entries with available: false -> zero 404 spam)
    void this.modelRegistry.loadManifestFromUrl('./models/manifest.json');

    // Physical Atmospheric Scattering Sky + Monsoon Cloud Deck + Night Stars & Moon
    this.skyAtmosphere = new SkyAtmosphere();
    this.scene.add(this.skyAtmosphere.group);
    this.atmosphereFx = new Stage4AtmosphereFx({
      rainSplashesEnabled: this.activeQuality.rainSplashesEnabled && !this.isSoftwareGl,
      maxRainSplashes: this.isSoftwareGl ? 0 : this.activeQuality.maxRainSplashes,
      coastalMistEnabled: this.activeQuality.coastalMistEnabled && !this.isSoftwareGl,
      lightningBoltsEnabled: this.activeQuality.lightningBoltsEnabled && !this.isSoftwareGl,
    });
    this.scene.add(this.atmosphereFx.group);

    // Stage 1 Physically Grounded Outdoor Lighting Rig:
    // Hemisphere Sky/Ground Bounce + Regional Shadow-Fill Ambient + 3-Cascade CSM Sun/Moon + Coastal Rim
    this.hemiLight = new THREE.HemisphereLight(0x7ca2cc, 0x262c33, 0.85);
    this.scene.add(this.hemiLight);

    this.ambientFillLight = new THREE.AmbientLight(0x3a4a5e, 0);
    this.scene.add(this.ambientFillLight);

    // Add 3-cascade CSM directional lights BEFORE rimLight so cascades occupy directionalLights[0..2]
    this.csmRig = new CsmShadowRig(this.scene);
    this.csmRig.configure(
      this.activeQuality.cascadedShadowsEnabled,
      this.activeQuality.shadowMapSize,
      this.activeQuality.softShadowsEnabled
    );

    // Subtle cool coastal rim backlight (directionalLights[3], no shadow map cost)
    this.rimLight = new THREE.DirectionalLight(0x6fa8d9, 0.42);
    this.scene.add(this.rimLight);
    this.scene.add(this.rimLight.target);

    // Dynamic real-time PointLight pool (4 Low/SoftGL .. 12 Ultra) + 100+ instanced night city lights
    const lightPoolCount = this.isSoftwareGl ? 4 : MAX_REAL_POINT_LIGHTS;
    for (let i = 0; i < lightPoolCount; i++) {
      const pl = new THREE.PointLight(0xffd699, 0, 280, 1.65);
      this.scene.add(pl);
      this.dynamicLights.push(pl);
    }
    this.nightLights = new NightCityLightSystem(this.scene);
    this.nightLights.setEnabled(this.activeQuality.nightCityLightsEnabled);

    // Build detailed static 3D coastal city & Stage 5 lazy 3D interiors
    const beforeStaticIdx = this.scene.children.length;
    this.buildStaticCity();
    for (let i = beforeStaticIdx; i < this.scene.children.length; i++) {
      this.coreStaticChildren.push(this.scene.children[i]);
    }
    this.interiors = new Interior3DManager(this.scene);

    // Dedicated Player Rig (Kai — seamlessly upgrades to GLB if char_kai is preloaded)
    const kaiVar = resolveCharacterVariation(0, 'kai', false);
    this.playerRig = this.modelRegistry.resolveSync(
      'char_kai',
      () => this.models.createCharacter('kai', false, !this.isSoftwareGl, 0),
      {
        shirtHex: kaiVar.shirtInt,
        pantsHex: kaiVar.pantsInt,
        skinHex: kaiVar.skinInt,
        hairHex: kaiVar.hairInt,
        heightScale: kaiVar.heightScale,
      }
    );
    this.scene.add(this.playerRig.group);

    // Objective Waypoint Beacon Column
    const beamGeo = this.trackGeo(new THREE.CylinderGeometry(14, 20, 320, 16, 1, true));
    beamGeo.translate(0, 160, 0);
    this.waypointBeamMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x00e5ff,
        transparent: true,
        opacity: 0.2,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    const beamMesh = new THREE.Mesh(beamGeo, this.waypointBeamMat);
    const ringGeo = this.trackGeo(new THREE.RingGeometry(24, 32, 28));
    ringGeo.rotateX(-Math.PI / 2);
    this.waypointRingMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x00e5ff,
        transparent: true,
        opacity: 0.8,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.waypointRingMesh = new THREE.Mesh(ringGeo, this.waypointRingMat);
    this.waypointRingMesh.position.y = 1.25;
    this.waypointGroup.add(beamMesh, this.waypointRingMesh);
    this.waypointGroup.visible = false;
    this.scene.add(this.waypointGroup);

    // Initialize dynamic object pools
    this.initPools();

    // 3D falling monsoon rain streak curtain
    this.rainPositions = new Float32Array(MAX_RAIN_STREAKS * 6);
    for (let i = 0; i < MAX_RAIN_STREAKS; i++) {
      const rx = (((i * 197) % 1000) / 1000 - 0.5) * 620;
      const ry = (i * 73) % 280;
      const rz = (((i * 353) % 1000) / 1000 - 0.5) * 620;
      const idx = i * 6;
      this.rainPositions[idx] = rx;
      this.rainPositions[idx + 1] = ry;
      this.rainPositions[idx + 2] = rz;
      this.rainPositions[idx + 3] = rx - 2.4;
      this.rainPositions[idx + 4] = ry - 20;
      this.rainPositions[idx + 5] = rz - 1.1;
    }
    const rainGeo = this.trackGeo(new THREE.BufferGeometry());
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    this.rainMat = this.trackMat(
      new THREE.LineBasicMaterial({
        color: 0xc2e2f2,
        transparent: true,
        opacity: 0.26,
        depthWrite: false,
      })
    );
    this.rainLines = new THREE.LineSegments(rainGeo, this.rainMat);
    this.rainLines.frustumCulled = false;
    this.scene.add(this.rainLines);

    // Stage 4: Instanced Madras Street Wear & Dynamic Combat Scorch Decals (added before CSM setup)
    this.decals = new MadrasDecalSystem(ROADS, maxAniso);
    this.decals.configure(
      this.activeQuality.worldDecalsEnabled,
      this.activeQuality.maxStaticDecals,
      this.activeQuality.maxDynamicDecals
    );
    this.scene.add(this.decals.group);

    // Stage 3 Texture Budget & KTX2/Basis Streaming Manager (tracks procedural + optional KTX2 VRAM)
    this.textureBudget = new TextureBudgetManager(this.activeQuality.textureMemoryBudgetMb);
    this.textureBudget.registerTexture({
      id: 'core_sky_dome',
      texture: this.materials.skyTexture,
      width: 512,
      height: 256,
      pinned: true,
    });
    this.textureBudget.registerTexture({
      id: 'core_cloth_normal',
      texture: this.materials.clothNormalMap,
      width: 128,
      height: 128,
      pinned: true,
    });
    this.textureBudget.registerTexture({
      id: 'core_car_flake_normal',
      texture: this.materials.carFlakeNormalMap,
      width: 128,
      height: 128,
      pinned: true,
    });
    this.textureBudget.registerTexture({
      id: 'core_car_wear_roughness',
      texture: this.materials.carWearRoughnessMap,
      width: 256,
      height: 256,
      pinned: true,
    });
    this.textureBudget.registerTexture({
      id: 'core_terrain_detail_maps',
      texture: null,
      width: 128,
      height: 256,
      pinned: true,
    });

    // Stage 1 & Stage 3 World Scale: 256 m Chunk Streamer + Modular Madras Buildings + HLOD Skyline + Vegetation/Props
    this.chunkStreamer = new WorldChunkRenderer({
      scene: this.scene,
      proceduralBuildings: PROCEDURAL_BUILDINGS,
      proceduralRoads: PROCEDURAL_ROADS,
      proceduralLamps: PROCEDURAL_STREET_LAMPS,
      proceduralPalms: PROCEDURAL_PALM_TREES,
      marinaBeachSlice: MARINA_BEACH_SLICE,
      windFoliageUniforms: this.windFoliageUniforms,
      sharedRoadMaterials: {
        roadMatH: this.materials.roadMatH,
        roadMatV: this.materials.roadMatV,
        curbMat: this.materials.curbMat,
        seawallMat: this.materials.seawallMat,
        crosswalkMat: this.materials.crosswalkMat,
      },
      terrainSegments: this.activeQuality.terrainSegmentsPerChunk,
      loadRadius: this.activeQuality.chunkLoadRadius,
      hlodRadius: this.activeQuality.chunkHlodRadius,
      modularBuildingDetailEnabled: this.activeQuality.modularBuildingDetailEnabled,
      streetPropsDensity: this.activeQuality.streetPropsDensity,
      terrainDetailNormalsEnabled: this.activeQuality.terrainDetailNormalsEnabled,
      anisotropy: maxAniso,
      castShadow: this.activeQuality.shadowsEnabled && !this.isSoftwareGl,
      onSetupMaterials: (obj) => this.csmRig.setupObjectMaterials(obj),
      resolveCustomBuildingObject: (b, idx) => this.instantiateCustomBuildingForRect(b, idx),
      matchCustomBuildingAsset: (b, idx, assetId) =>
        resolveBuildingCustomAssignment(b, ROADS, idx).assetId === assetId,
    });
    this.chunkStreamer.update(this.lastFocusX, this.lastFocusZ, 0.5);

    // Load real Greater Chennai Corporation geodata (public/geo/*.bin) as the primary 3D city world
    this.chennaiPlayable = new ChennaiPlayableController(this.scene);
    this.chennaiMacroLoadPromise = this.initChennaiMacroLayer();
    this.setChennaiMacroMode(true);

    // Bind CSM uniforms non-destructively to all lit PBR/Lambert materials built so far
    this.csmRig.setupObjectMaterials(this.scene);

    // Setup Modern AAA Post-Processing on hardware GPUs (with hardware DepthTexture for Stage 2 GTAO + Wet SSR)
    if (!this.isSoftwareGl) {
      try {
        const pr = Math.min(dpr, this.activeQuality.pixelRatioCap);
        const rtW = Math.max(64, Math.floor(this.viewW * pr));
        const rtH = Math.max(64, Math.floor(this.viewH * pr));
        // Dedicated scene render target + DepthTexture, completely isolated from EffectComposer's
        // ping-pong targets so post-FX passes sampling scene depth NEVER form a WebGL2 feedback loop.
        const sceneDepthTex = new THREE.DepthTexture(rtW, rtH, THREE.UnsignedIntType);
        sceneDepthTex.format = THREE.DepthFormat;
        sceneDepthTex.minFilter = THREE.NearestFilter;
        sceneDepthTex.magFilter = THREE.NearestFilter;
        const sceneRT = new THREE.WebGLRenderTarget(rtW, rtH, {
          type: THREE.HalfFloatType,
          depthBuffer: true,
          depthTexture: sceneDepthTex,
        });
        this.sceneDepthTex = sceneDepthTex;
        this.sceneRenderTarget = sceneRT;

        const hdrTarget = new THREE.WebGLRenderTarget(rtW, rtH, {
          type: THREE.HalfFloatType,
          depthBuffer: false,
          stencilBuffer: false,
        });
        const composer = new EffectComposer(this.renderer, hdrTarget);
        composer.setPixelRatio(pr);
        composer.setSize(this.viewW, this.viewH);

        const sceneBlitMat = new THREE.ShaderMaterial({
          glslVersion: THREE.GLSL3,
          uniforms: { tDiffuse: { value: null } },
          vertexShader: /* glsl */ `
            out vec2 vUv;
            void main() {
              vUv = uv;
              gl_Position = vec4(position.xy, 0.0, 1.0);
            }
          `,
          fragmentShader: /* glsl */ `
            precision highp float;
            uniform sampler2D tDiffuse;
            in vec2 vUv;
            out vec4 fragColor;
            void main() {
              vec4 c = texture(tDiffuse, vUv);
              if (any(isnan(c.rgb)) || any(isinf(c.rgb))) {
                c.rgb = vec3(0.03, 0.05, 0.09);
              }
              c.rgb = clamp(c.rgb, vec3(0.0), vec3(18.0));
              c.a = clamp(isnan(c.a) || isinf(c.a) ? 1.0 : c.a, 0.0, 1.0);
              fragColor = c;
            }
          `,
          depthTest: false,
          depthWrite: false,
        });
        const sceneBlitQuad = new FullScreenQuad(sceneBlitMat);
        this.sceneBlitMat = sceneBlitMat;
        this.sceneBlitQuad = sceneBlitQuad;

        class IsolatedSceneCapturePass extends Pass {
          public override needsSwap = true;
          public override clear = false;
          public constructor(private readonly owner: ThreeRenderer) {
            super();
          }
          public override render(
            renderer: THREE.WebGLRenderer,
            writeBuffer: THREE.WebGLRenderTarget
          ): void {
            const rt = this.owner.sceneRenderTarget;
            const dTex = this.owner.sceneDepthTex;
            const blitMat = this.owner.sceneBlitMat;
            const blitQuad = this.owner.sceneBlitQuad;
            if (!rt || !blitMat || !blitQuad) return;
            const prevAutoClear = renderer.autoClear;
            renderer.autoClear = true;
            renderer.setRenderTarget(rt);
            renderer.clear();
            renderer.render(this.owner.scene, this.owner.camera);
            // Snapshot real scene pass stats before fullscreen post-FX blit resets renderer.info.render
            this.owner.lastSceneDrawCalls = renderer.info.render.calls;
            this.owner.lastSceneTriangles = renderer.info.render.triangles;
            this.owner.lastSceneDepthTex = dTex;
            blitMat.uniforms.tDiffuse.value = rt.texture;
            renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
            blitQuad.render(renderer);
            renderer.autoClear = prevAutoClear;
          }
        }
        composer.addPass(new IsolatedSceneCapturePass(this));
        const bloom = new UnrealBloomPass(
          new THREE.Vector2(this.viewW, this.viewH),
          0.18, // calibrated HDR bloom strength (preserves lamp color saturation)
          0.36, // tight soft glow halo
          1.20  // only true HDR emissives (headlights, sirens, neon, fires) bloom
        );
        bloom.enabled = this.activeQuality.bloomEnabled;
        composer.addPass(bloom);
        composer.addPass(new OutputPass());
        const postFx = createModernPostFxPasses(this.viewW, this.viewH, pr);
        composer.addPass(postFx.fxaaPass);
        composer.addPass(postFx.gradePass);
        this.composer = composer;
        this.bloomPass = bloom;
        this.postFx = postFx;

        // Lightweight 16x16 downsample RT for 16-bin log-luminance histogram Eye Adaptation
        this.eyeAdaptTarget = new THREE.WebGLRenderTarget(16, 16, {
          type: THREE.UnsignedByteType,
          minFilter: THREE.LinearFilter,
          magFilter: THREE.LinearFilter,
          depthBuffer: false,
          stencilBuffer: false,
        });
        this.eyeAdaptMat = new THREE.ShaderMaterial({
          uniforms: { tDiffuse: { value: null } },
          vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
          fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main() { gl_FragColor = texture2D(tDiffuse, vUv); }',
          depthTest: false,
          depthWrite: false,
        });
        this.eyeAdaptQuad = new FullScreenQuad(this.eyeAdaptMat);
        this.renderer.compile(this.scene, this.camera);

        // Lazy-load Stage 2 (GTAO + Wet SSR), Stage 3 (Volumetric Fog + God Rays), and Stage 5 (Filmic Camera & 3D LUT)
        if (this.activeQuality.ssaoEnabled || this.activeQuality.ssrEnabled) {
          this.ensureStage2PostFxLoaded();
        }
        if (this.activeQuality.volumetricFogEnabled || this.activeQuality.godRaysEnabled) {
          this.ensureStage3PostFxLoaded();
        }
        if (
          this.activeQuality.taaEnabled ||
          this.activeQuality.motionBlurEnabled ||
          this.activeQuality.dofEnabled ||
          this.activeQuality.colorLutEnabled
        ) {
          this.ensureStage5PostFxLoaded();
        }
      } catch {
        this.composer = null;
        this.bloomPass = null;
        this.postFx = null;
      }
    }
  }

  private ensureStage2PostFxLoaded(): void {
    if (this.isSoftwareGl || !this.composer || this.stage2Pass || this.stage2Loading) return;
    this.stage2Loading = true;
    void import('./stage2PostFx')
      .then((mod) => {
        if (this.disposed || !this.composer) return;
        const pr = Math.min(this.baseDpr, this.activeQuality.pixelRatioCap);
        const effW = Math.max(64, Math.floor(this.viewW * pr));
        const effH = Math.max(64, Math.floor(this.viewH * pr));
        const pass = mod.createStage2ScreenSpacePass(
          this.camera,
          effW,
          effH,
          () => this.lastSceneDepthTex
        );
        // Insert immediately after IsolatedSceneCapturePass (index 0) and BEFORE UnrealBloomPass
        this.composer.insertPass(pass, 1);
        this.stage2Pass = pass;
      })
      .catch((err) => {
        console.warn('[ThreeRenderer] Stage 2 Screen-Space PostFX load failed:', err);
      })
      .finally(() => {
        this.stage2Loading = false;
      });
  }

  private ensureStage3PostFxLoaded(): void {
    if (this.isSoftwareGl || !this.composer || this.stage3Pass || this.stage3Loading) return;
    this.stage3Loading = true;
    void import('./stage3AtmospherePostFx')
      .then((mod) => {
        if (this.disposed || !this.composer) return;
        const pr = Math.min(this.baseDpr, this.activeQuality.pixelRatioCap);
        const effW = Math.max(64, Math.floor(this.viewW * pr));
        const effH = Math.max(64, Math.floor(this.viewH * pr));
        const pass = mod.createStage3VolumetricPass(
          this.camera,
          () => this.lastSceneDepthTex,
          effW,
          effH
        );
        // Insert immediately BEFORE UnrealBloomPass (and after Stage 2 if loaded)
        const bloomIdx = this.bloomPass ? this.composer.passes.indexOf(this.bloomPass) : -1;
        const insertIdx = bloomIdx >= 0 ? bloomIdx : Math.min(2, this.composer.passes.length);
        this.composer.insertPass(pass, insertIdx);
        this.stage3Pass = pass;
      })
      .catch((err) => {
        console.warn('[ThreeRenderer] Stage 3 Volumetric PostFX load failed:', err);
      })
      .finally(() => {
        this.stage3Loading = false;
      });
  }

  private ensureStage5PostFxLoaded(): void {
    if (this.isSoftwareGl || !this.composer || this.stage5Pass || this.stage5Loading) return;
    this.stage5Loading = true;
    void import('./stage5FilmicPostFx')
      .then((mod) => {
        if (this.disposed || !this.composer) return;
        const pr = Math.min(this.baseDpr, this.activeQuality.pixelRatioCap);
        const effW = Math.max(64, Math.floor(this.viewW * pr));
        const effH = Math.max(64, Math.floor(this.viewH * pr));
        const pass = mod.createStage5FilmicPass(
          this.camera,
          () => this.lastSceneDepthTex,
          effW,
          effH
        );
        // Insert right BEFORE final ModernCinematicShader (gradePass) and AFTER OutputPass + FXAA
        const gradeIdx = this.postFx?.gradePass
          ? this.composer.passes.indexOf(this.postFx.gradePass)
          : -1;
        const insertIdx = gradeIdx >= 0 ? gradeIdx : this.composer.passes.length;
        this.composer.insertPass(pass, insertIdx);
        this.stage5Pass = pass;
      })
      .catch((err) => {
        console.warn('[ThreeRenderer] Stage 5 Filmic Camera PostFX load failed:', err);
      })
      .finally(() => {
        this.stage5Loading = false;
      });
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.disposableGeos.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.disposableMats.push(m);
    return m;
  }

  public isThirdPerson(): boolean {
    return true;
  }

  public getCameraYaw(): number {
    return this.cameraYaw;
  }

  public adjustCameraOrbit(deltaYaw: number, deltaPitch: number): void {
    this.userOrbitOffset = normalizeAngle(this.userOrbitOffset + deltaYaw);
    // Clamp manual vertical pitch within sane horizon/skyline limits
    this.userPitchOffset = Math.max(
      MIN_USER_PITCH_RAD,
      Math.min(MAX_USER_PITCH_RAD, this.userPitchOffset + deltaPitch)
    );
    // Hold manual look for 1.5 s before auto-recenter gently returns behind Kai / vehicle
    this.userOrbitHoldTimer = 1.5;
  }

  public screenToWorld(screenX: number, screenY: number): { x: number; y: number } | null {
    if (this.viewW <= 0 || this.viewH <= 0) return null;
    _ndc.set((screenX / this.viewW) * 2 - 1, -(screenY / this.viewH) * 2 + 1);
    _raycaster.setFromCamera(_ndc, this.camera);
    _aimPlane.constant = -(getGroundHeight(this.lastPlayerX, this.lastPlayerZ) + 16);
    const hit = _raycaster.ray.intersectPlane(_aimPlane, _hitPoint);
    if (!hit) return null;
    return { x: _hitPoint.x, y: _hitPoint.z };
  }

  public resize(width: number, height: number, dpr: number): void {
    if (this.disposed) return;
    this.baseDpr = Math.max(1, dpr);
    this.viewW = Math.max(320, Math.floor(width));
    this.viewH = Math.max(240, Math.floor(height));
    this.camera.aspect = this.viewW / this.viewH;
    this.camera.updateProjectionMatrix();
    const pr = Math.min(this.baseDpr, this.activeQuality.pixelRatioCap);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(this.viewW, this.viewH, false);
    if (this.composer) {
      const effW = Math.max(64, Math.floor(this.viewW * pr));
      const effH = Math.max(64, Math.floor(this.viewH * pr));
      if (this.sceneDepthTex?.image) {
        this.sceneDepthTex.image.width = effW;
        this.sceneDepthTex.image.height = effH;
      }
      this.sceneRenderTarget?.setSize(effW, effH);
      this.composer.setPixelRatio(pr);
      this.composer.setSize(this.viewW, this.viewH);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(this.viewW, this.viewH);
    }
    this.postFx?.resize(this.viewW, this.viewH, pr);
  }

  public getViewportSize(): ViewportSize {
    return { width: this.viewW, height: this.viewH };
  }

  public getDebugStats(): RenderDebugStats {
    const info = this.renderer.info;
    const csmVramMb =
      this.activeQuality.shadowsEnabled && this.activeQuality.shadowMapSize > 0
        ? (this.activeQuality.csmCascades *
            this.activeQuality.shadowMapSize *
            this.activeQuality.shadowMapSize *
            4) /
          (1024 * 1024)
        : 0;
    const stage2VramMb =
      this.stage2Pass && (this.activeQuality.ssaoEnabled || this.activeQuality.ssrEnabled) ? 14 : 0;
    const stage3VramMb =
      this.stage3Pass &&
      (this.activeQuality.volumetricFogEnabled || this.activeQuality.godRaysEnabled)
        ? 6
        : 0;
    const stage5VramMb =
      this.stage5Pass &&
      (this.activeQuality.taaEnabled ||
        this.activeQuality.motionBlurEnabled ||
        this.activeQuality.dofEnabled ||
        this.activeQuality.colorLutEnabled)
        ? 11
        : 0;
    const estVramMb =
      Math.round(
        (info.memory.textures * 2.8 +
          info.memory.geometries * 0.14 +
          csmVramMb +
          stage2VramMb +
          stage3VramMb +
          stage5VramMb +
          (this.composer &&
          (this.activeQuality.bloomEnabled ||
            this.activeQuality.ssaoEnabled ||
            this.activeQuality.ssrEnabled ||
            this.activeQuality.volumetricFogEnabled ||
            this.activeQuality.godRaysEnabled ||
            this.activeQuality.taaEnabled ||
            this.activeQuality.motionBlurEnabled ||
            this.activeQuality.dofEnabled ||
            this.activeQuality.colorLutEnabled)
            ? 28
            : 0)) *
          10
      ) / 10;
    return {
      fps: Math.round(1000 / Math.max(1, this.smoothFrameMs)),
      frameMs: Math.round(this.smoothFrameMs * 10) / 10,
      drawCalls: this.lastSceneDrawCalls > 0 ? this.lastSceneDrawCalls : info.render.calls,
      triangles: this.lastSceneTriangles > 0 ? this.lastSceneTriangles : info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      activeLights: this.lastActiveLightCount,
      visibleCityLights: this.nightLights.getVisibleCityLightCount(),
      shadowInfo: this.csmRig.getShadowLabel(),
      stage2Info: formatStage2Label(
        this.activeQuality.ssaoEnabled && Boolean(this.stage2Pass),
        this.activeQuality.ssrEnabled && Boolean(this.stage2Pass)
      ),
      stage3Info: formatStage3Label(
        this.activeQuality.volumetricFogEnabled && Boolean(this.stage3Pass),
        this.activeQuality.godRaysEnabled && Boolean(this.stage3Pass)
      ),
      stage4Info: formatStage4Label(
        this.activeQuality.interiorParallaxEnabled,
        this.decals.getStaticVisibleCount(),
        this.decals.getDynamicVisibleCount()
      ),
      stage5Info: formatStage5Label(
        this.activeQuality.taaEnabled && Boolean(this.stage5Pass),
        this.activeQuality.motionBlurEnabled && Boolean(this.stage5Pass),
        this.activeQuality.dofEnabled && Boolean(this.stage5Pass),
        this.activeQuality.colorLutEnabled && Boolean(this.stage5Pass)
      ),
      probeZone: this.lastProbeZoneName,
      estVramMb,
      preset: this.activeQuality.id.toUpperCase(),
      isSoftwareGl: this.isSoftwareGl,
      solarAltDeg: this.lastSolar ? Math.round(this.lastSolar.altitudeDeg * 10) / 10 : 0,
      solarAzDeg: this.lastSolar ? Math.round(this.lastSolar.azimuthDeg) : 0,
      colorTempK: this.lastSolar?.colorTempK ?? 5800,
      worldXMeters: Math.round(worldToMeters(this.lastPlayerX)),
      worldZMeters: Math.round(worldToMeters(this.lastPlayerZ)),
      worldStreamInfo: (() => {
        const q = this.chunkStreamer.quadtreeStats;
        const qtLabel = `Q[${q.tier0}/${q.tier1}/${q.tier2}/${q.tier3}]`;
        if (this.chennaiMacroMode && this.chennaiMacro) {
          const t = this.chennaiMacro.getTelemetry();
          return `GCC 443.9km² · ${t.roadCount} rd · ${t.buildingCount} bld · Q[${t.tier0}/${t.tier1}/${t.tier2}/${t.tier3}] · FO#${t.rebaseCount}`;
        }
        return `${this.chunkStreamer.loadedChunkCount}/${this.chunkStreamer.totalChunkCount} ch (${this.chunkStreamer.hlodChunkCount} HLOD) ${qtLabel} · ${getGroundHeightMeters(this.lastPlayerX, this.lastPlayerZ).toFixed(1)}m`;
      })(),
      modelPipelineInfo: (() => {
        const p = this.modelRegistry.getPipelineStats();
        const c = this.entityLodCounters;
        return `${p.loadedCount}/${p.totalCatalogCount} GLB · L0:${c.lod0} L1:${c.lod1} L2:${c.lod2}`;
      })(),
      textureBudgetInfo: this.textureBudget.formatTelemetryLabel(),
      weatherInfo: `${this.lastWeatherLabel} · ${Math.round(this.lastCloudCover * 100)}% cld · ${Math.round(this.lastWetness * 100)}% wet · ${Math.round(this.lastWindKmh)}km/h`,
      exposureInfo: `exp ${this.eyeAdaptation.state.currentExposure.toFixed(2)} (tgt ${this.eyeAdaptation.state.targetExposure.toFixed(2)}) · lum ${this.eyeAdaptation.state.avgLuminance.toFixed(2)}`,
    };
  }

  /**
   * Captures the live WebGL2 framebuffer immediately as a PNG data URL.
   * Caller should invoke immediately after `render(...)` in the same frame turn.
   */
  public captureCanvasPng(): string | null {
    if (this.disposed) return null;
    try {
      return this.renderer.domElement.toDataURL('image/png');
    } catch {
      return null;
    }
  }

  private resolveNpcGlbAssetId(variant: CharacterSpriteVariant): string {
    const candidates = resolveNpcGlbCandidates(variant);
    for (let i = 0; i < candidates.length; i++) {
      if (this.modelRegistry.hasLoaded(candidates[i])) {
        return candidates[i];
      }
    }
    return candidates[candidates.length - 1];
  }

  private matchesNpcVariantAsset(variant: CharacterSpriteVariant, assetId: string): boolean {
    return resolveNpcGlbCandidates(variant).includes(assetId);
  }

  private resolveVehicleGlbAssetId(kind: VehicleKind, id: number, archetype: ReturnType<typeof resolveVehicleArchetype>): string {
    const candidates = resolveCustomVehicleCandidates(kind, id, archetype);
    for (let i = 0; i < candidates.length; i++) {
      if (this.modelRegistry.hasLoaded(candidates[i])) {
        return candidates[i];
      }
    }
    return candidates[candidates.length - 1];
  }

  private syncCharacterCustomWeaponGlb(
    rig: CharacterRig,
    weapon: WeaponId,
    variant: CharacterSpriteVariant | KaiOutfitId,
    entitySeed: number
  ): void {
    const customWpnId = resolveCustomWeaponAssetId(weapon, variant, entitySeed);
    if (!customWpnId || !this.modelRegistry.hasLoaded(customWpnId)) return;
    const slotKey =
      weapon === 'pipe'
        ? 'pipe'
        : weapon === 'pistol'
          ? 'pistol'
          : weapon === 'smg'
            ? 'smg'
            : weapon === 'shotgun'
              ? 'shotgun'
              : null;
    if (!slotKey) return;
    const slotContainer = rig.weaponMeshes[slotKey];
    if (!slotContainer || slotContainer.userData?.glbWeaponId === customWpnId) return;
    if (this.modelRegistry.replaceWeaponSlotWithGlb(slotContainer, customWpnId)) {
      this.csmRig.setupObjectMaterials(slotContainer);
    }
  }

  private buildHidingSpotsVisuals(spots: readonly HidingSpot[]): void {
    if (this.hideoutsBuilt || spots.length === 0) return;
    this.hideoutsBuilt = true;
    this.hideoutGroup.name = 'police_hiding_spots';

    const crateMat = new THREE.MeshStandardMaterial({
      color: 0x6f5136,
      roughness: 0.9,
      metalness: 0.05,
    });
    const bushMat = new THREE.MeshStandardMaterial({
      color: 0x1d4d2c,
      roughness: 0.92,
      metalness: 0.02,
    });
    const bushTopMat = new THREE.MeshStandardMaterial({
      color: 0x2b6b3c,
      roughness: 0.88,
      metalness: 0.02,
    });
    const sheetMat = new THREE.MeshStandardMaterial({
      color: 0x4b5d6b,
      roughness: 0.65,
      metalness: 0.45,
    });
    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0x3f4750,
      roughness: 0.9,
      metalness: 0.06,
    });

    const crateGeo = new THREE.BoxGeometry(16, 14, 16);
    const smallCrateGeo = new THREE.BoxGeometry(12, 10, 12);
    const bushGeo = new THREE.DodecahedronGeometry(12, 1);
    const poleGeo = new THREE.CylinderGeometry(1.1, 1.3, 30, 6);
    const canopyGeo = new THREE.BoxGeometry(58, 2.2, 42);
    const ringGeo = new THREE.RingGeometry(0.84, 1.0, 28);
    ringGeo.rotateX(-Math.PI / 2);

    for (let i = 0; i < spots.length; i++) {
      const s = spots[i];
      const gy = getGroundHeight(s.x, s.y);
      const anchor = new THREE.Group();
      anchor.position.set(s.x, gy, s.y);

      if (s.kind === 'bush_grove') {
        // Lush layered casuarina / coastal bush ring that Kai can crouch inside
        for (let b = 0; b < 6; b++) {
          const ang = (b / 6) * Math.PI * 2 + (i % 3) * 0.4;
          const dist = s.radius * 0.46;
          const bush = new THREE.Mesh(bushGeo, b % 2 === 0 ? bushMat : bushTopMat);
          bush.position.set(Math.cos(ang) * dist, 8.5 + (b % 2) * 2.5, Math.sin(ang) * dist);
          bush.scale.set(1.25, 0.9 + (b % 2) * 0.25, 1.2);
          bush.castShadow = !this.isSoftwareGl;
          bush.receiveShadow = true;
          anchor.add(bush);
        }
      } else if (s.kind === 'crate_yard') {
        // U-shaped harbour cargo crate stacks open on one side for car or foot entry
        const offsets: Array<[number, number, number, boolean]> = [
          [-s.radius * 0.56, 7, -14, false],
          [-s.radius * 0.56, 7, 14, false],
          [-s.radius * 0.56, 19, 0, true],
          [s.radius * 0.56, 7, -14, false],
          [s.radius * 0.56, 7, 14, false],
          [0, 7, -s.radius * 0.58, false],
        ];
        for (const [ox, oy, oz, small] of offsets) {
          const m = new THREE.Mesh(small ? smallCrateGeo : crateGeo, crateMat);
          m.position.set(ox, oy, oz);
          m.castShadow = !this.isSoftwareGl;
          m.receiveShadow = true;
          anchor.add(m);
        }
      } else if (s.kind === 'alley_alcove') {
        // Corrugated tin overhang + back-alley storage crates
        const roof = new THREE.Mesh(canopyGeo, sheetMat);
        roof.position.set(0, 29, 0);
        roof.scale.set(0.75, 1, 0.72);
        roof.rotation.z = 0.08;
        roof.castShadow = !this.isSoftwareGl;
        anchor.add(roof);
        for (const [px, pz] of [
          [-19, -12],
          [19, -12],
          [-19, 12],
          [19, 12],
        ]) {
          const p = new THREE.Mesh(poleGeo, concreteMat);
          p.position.set(px, 14.5, pz);
          anchor.add(p);
        }
        const c1 = new THREE.Mesh(crateGeo, crateMat);
        c1.position.set(-15, 7, -10);
        anchor.add(c1);
        const c2 = new THREE.Mesh(smallCrateGeo, crateMat);
        c2.position.set(15, 5, -10);
        anchor.add(c2);
      } else if (s.kind === 'parking_nook') {
        // Vehicle-accessible corrugated parking canopy bay
        const roof = new THREE.Mesh(canopyGeo, sheetMat);
        roof.position.set(0, 32, 0);
        roof.scale.set(1.15, 1, 1.05);
        roof.castShadow = !this.isSoftwareGl;
        anchor.add(roof);
        for (const [px, pz] of [
          [-29, -19],
          [29, -19],
          [-29, 19],
          [29, 19],
        ]) {
          const p = new THREE.Mesh(poleGeo, concreteMat);
          p.position.set(px, 15.5, pz);
          p.scale.set(1.3, 1.08, 1.3);
          anchor.add(p);
        }
      } else {
        // under_bridge: concrete shadow bay markers flanking the dark underpass hideout
        for (const [px, pz] of [
          [-s.radius * 0.55, -s.radius * 0.45],
          [s.radius * 0.55, -s.radius * 0.45],
          [-s.radius * 0.55, s.radius * 0.45],
          [s.radius * 0.55, s.radius * 0.45],
        ]) {
          const pier = new THREE.Mesh(poleGeo, concreteMat);
          pier.position.set(px, 18, pz);
          pier.scale.set(2.4, 1.25, 2.4);
          anchor.add(pier);
        }
      }

      // Subtle emerald ground ring (ONLY visible while wanted so free-roam stays completely clean!)
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x10b981,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.set(0, 0.55, 0);
      ring.scale.set(s.radius, 1, s.radius);
      ring.visible = false;
      anchor.add(ring);

      this.hideoutRings.push({ spot: s, mesh: ring, mat: ringMat });
      this.hideoutGroup.add(anchor);
    }

    this.csmRig.setupObjectMaterials(this.hideoutGroup);
    this.scene.add(this.hideoutGroup);
  }

  private handleGlbAssetLoaded(assetId: string): void {
    if (this.disposed) return;

    if (assetId === 'char_kai' && this.playerRig && !this.playerRig.glbRoot) {
      const kaiVar = resolveCharacterVariation(0, this.playerOutfitCached, false);
      if (
        this.modelRegistry.applyCachedAssetToRig('char_kai', this.playerRig, {
          shirtHex: this.playerRig.baseShirtColor.getHex(),
          pantsHex: kaiVar.pantsInt,
          skinHex: kaiVar.skinInt,
          hairHex: kaiVar.hairInt,
          heightScale: kaiVar.heightScale,
        })
      ) {
        this.csmRig.setupObjectMaterials(this.playerRig.group);
      }
    }

    for (const [vehId, rig] of this.vehicleRigs.entries()) {
      if (rig.glbRoot) continue;
      const candidates = resolveCustomVehicleCandidates(rig.kind, vehId, rig.archetype);
      if (candidates.includes(assetId)) {
        if (this.modelRegistry.applyCachedAssetToRig(assetId, rig)) {
          this.csmRig.setupObjectMaterials(rig.group);
        }
      }
    }

    if (assetId === 'landmark_indo_saracenic_dome' && !this.landmarkDomeGroup) {
      this.mountStaticHeritageDomes();
    }
    this.customWorld?.onAssetLoaded(assetId);
    this.chennaiMacro?.onAssetLoaded(assetId);
    this.chennaiPlayable?.onAssetLoaded(assetId);
    if (ALL_CUSTOM_BUILDING_ASSET_IDS.includes(assetId)) {
      this.upgradeCoreBuildingsForAsset(assetId);
      this.chunkStreamer.refreshChunksForCustomBuildingAsset(assetId);
    }

    for (const [id, rig] of this.npcRigs.entries()) {
      if (rig.glbRoot) continue;
      const variant = this.npcVariants.get(id) ?? 'civilian_a';
      if (this.matchesNpcVariantAsset(variant, assetId)) {
        const preferredId = this.resolveNpcGlbAssetId(variant);
        const charVar = resolveCharacterVariation(id, variant, variant === 'boss_rathnavel');
        if (
          this.modelRegistry.applyCachedAssetToRig(preferredId, rig, {
            shirtHex: charVar.shirtInt,
            pantsHex: charVar.pantsInt,
            skinHex: charVar.skinInt,
            hairHex: charVar.hairInt,
            accentHex: charVar.accentInt,
            heightScale: charVar.heightScale,
          })
        ) {
          this.csmRig.setupObjectMaterials(rig.group);
        }
      }
    }
  }

  /**
   * Mounts static, non-functional Indo-Saracenic dome GLB crowns onto iconic grand heritage
   * rooftops in Old Town & Marina Hills (e.g. High Court / Ripon / Senate House silhouettes).
   * Frozen matrices (`matrixAutoUpdate = false`) guarantee zero per-frame animation overhead.
   */
  private mountStaticHeritageDomes(): void {
    const group = new THREE.Group();
    group.name = 'static_heritage_domes';
    let placed = 0;

    for (let i = 0; i < CORE_BUILDINGS.length && placed < 10; i++) {
      const b = CORE_BUILDINGS[i];
      if (b.id !== 'lighthouse') continue;
      if (b.district !== 'old_town' && b.district !== 'marina_hills') continue;
      if (b.w < 105 || b.h < 105) continue;

      const dome = this.modelRegistry.instantiateStaticLandmark('landmark_indo_saracenic_dome');
      if (!dome) break;

      const cx = b.x + b.w * 0.5;
      const cz = b.y + b.h * 0.5;
      const groundY = getGroundHeight(cx, cz);
      const podH = 22;
      const totalH = 82 + b.heightOffset * 4.6;
      const upperH = Math.max(36, totalH - podH);
      const roofY = groundY + podH + upperH;

      // Proportion dome cleanly to fit within 70% of building rooftop width
      const targetSpan = Math.min(b.w, b.h) * 0.62;
      const domeNominalSpan = 6.0 * 13.5; // 81 wu
      const relScale = Math.max(0.55, Math.min(1.45, targetSpan / domeNominalSpan));

      dome.position.set(cx, roofY - 1.5, cz);
      dome.scale.setScalar(relScale);
      dome.updateMatrixWorld(true);
      dome.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.castShadow = !this.isSoftwareGl;
          obj.receiveShadow = true;
          obj.matrixAutoUpdate = false;
          obj.updateMatrix();
        }
      });
      group.add(dome);
      placed++;
    }

    if (placed > 0) {
      group.visible = !this.chennaiMacroMode;
      this.csmRig.setupObjectMaterials(group);
      this.scene.add(group);
      this.landmarkDomeGroup = group;
    }
  }

  private instantiateCustomBuildingForRect(b: BuildingRect, index: number): THREE.Object3D | null {
    const assign = resolveBuildingCustomAssignment(b, ROADS, index);
    const obj = this.modelRegistry.instantiateStaticObject(assign.assetId, {
      keepNativeAxis: true,
      castShadow: this.activeQuality.shadowsEnabled && !this.isSoftwareGl,
      receiveShadow: true,
    });
    if (!obj) return null;

    const gy = getGroundHeight(assign.cx, assign.cz);
    const wrapper = new THREE.Group();
    wrapper.name = `core_glb_${b.id}`;
    wrapper.position.set(assign.cx, gy + assign.yOffset, assign.cz);

    obj.position.set(0, 0, 0);
    obj.rotation.set(0, assign.rotY, 0);
    obj.scale.set(
      obj.scale.x * assign.scaleX,
      obj.scale.y * assign.scaleY,
      obj.scale.z * assign.scaleZ
    );
    wrapper.add(obj);

    // Grounded masonry plinth skirt eliminates air gaps on coastal slopes & hilly lots
    const plinthGeo = this.trackGeo(new THREE.BoxGeometry(b.w * 0.96, 16, b.h * 0.96));
    const plinth = new THREE.Mesh(plinthGeo, this.materials.podiumMat);
    plinth.position.set(0, -7.2, 0);
    plinth.receiveShadow = true;
    wrapper.add(plinth);

    wrapper.updateMatrixWorld(true);
    return wrapper;
  }

  private upgradeCoreBuildingsForAsset(assetId: string): void {
    for (let i = 0; i < this.coreBuildingUpgradeSlots.length; i++) {
      const slot = this.coreBuildingUpgradeSlots[i];
      if (slot.replaced || slot.assetId !== assetId) continue;
      const obj = this.instantiateCustomBuildingForRect(slot.b, slot.bIdx);
      if (!obj) continue;
      slot.replaced = true;
      this.scene.remove(slot.fallbackGroup);
      obj.traverse((ch) => {
        if ((ch as THREE.Mesh).isMesh) {
          ch.matrixAutoUpdate = false;
          ch.updateMatrix();
        }
      });
      this.csmRig.setupObjectMaterials(obj);
      this.scene.add(obj);
    }
  }

  private applyQualityPreset(state: RenderWorldState): void {
    const req = state.settings.qualityPreset ?? 'auto';
    const fx = state.settings.graphicsEffects;
    // Bitmask of tri-state (undefined/true/false) per-effect overrides — zero string allocations
    const fxMask =
      (fx?.cascadedShadows === true ? 1 : fx?.cascadedShadows === false ? 2 : 0) |
      ((fx?.softShadows === true ? 1 : fx?.softShadows === false ? 2 : 0) << 2) |
      ((fx?.nightCityLights === true ? 1 : fx?.nightCityLights === false ? 2 : 0) << 4) |
      ((fx?.irradianceProbes === true ? 1 : fx?.irradianceProbes === false ? 2 : 0) << 6) |
      ((fx?.ssao === true ? 1 : fx?.ssao === false ? 2 : 0) << 8) |
      ((fx?.ssr === true ? 1 : fx?.ssr === false ? 2 : 0) << 10) |
      ((fx?.bloom === true ? 1 : fx?.bloom === false ? 2 : 0) << 12) |
      ((fx?.volumetricFog === true ? 1 : fx?.volumetricFog === false ? 2 : 0) << 14) |
      ((fx?.godRays === true ? 1 : fx?.godRays === false ? 2 : 0) << 16) |
      ((fx?.windFoliage === true ? 1 : fx?.windFoliage === false ? 2 : 0) << 18) |
      ((fx?.interiorParallax === true ? 1 : fx?.interiorParallax === false ? 2 : 0) << 20) |
      ((fx?.worldDecals === true ? 1 : fx?.worldDecals === false ? 2 : 0) << 22);
    const fxMask2 =
      (fx?.taa === true ? 1 : fx?.taa === false ? 2 : 0) |
      ((fx?.motionBlur === true ? 1 : fx?.motionBlur === false ? 2 : 0) << 2) |
      ((fx?.depthOfField === true ? 1 : fx?.depthOfField === false ? 2 : 0) << 4) |
      ((fx?.colorLut === true ? 1 : fx?.colorLut === false ? 2 : 0) << 6);
    if (
      req === this.appliedQualityId &&
      fxMask === this.appliedEffectsMask &&
      fxMask2 === this.appliedEffectsMask2
    ) {
      return;
    }
    this.appliedQualityId = req;
    this.appliedEffectsMask = fxMask;
    this.appliedEffectsMask2 = fxMask2;

    const prevShadowsEnabled = this.renderer.shadowMap.enabled;
    const hwCores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency ?? 4 : 4;
    this.isMobileDevice = detectMobileDevice();
    this.activeQuality = resolveQualityPreset(req, this.isSoftwareGl, hwCores, fx, this.isMobileDevice);
    this.autoLagFrameStreak = 0;
    this.autoLagThrottled = false;

    const pr = Math.min(this.baseDpr, this.activeQuality.pixelRatioCap);
    this.renderer.setPixelRatio(pr);
    this.renderer.shadowMap.enabled = this.activeQuality.shadowsEnabled;
    this.csmRig.configure(
      this.activeQuality.cascadedShadowsEnabled,
      this.activeQuality.shadowMapSize,
      this.activeQuality.softShadowsEnabled
    );
    this.nightLights.setEnabled(this.activeQuality.nightCityLightsEnabled);
    this.decals.configure(
      this.activeQuality.worldDecalsEnabled,
      this.activeQuality.maxStaticDecals,
      this.activeQuality.maxDynamicDecals
    );
    if (this.bloomPass) {
      this.bloomPass.enabled = this.activeQuality.bloomEnabled;
    }
    if (this.activeQuality.ssaoEnabled || this.activeQuality.ssrEnabled) {
      this.ensureStage2PostFxLoaded();
    }
    if (this.activeQuality.volumetricFogEnabled || this.activeQuality.godRaysEnabled) {
      this.ensureStage3PostFxLoaded();
    }
    if (
      this.activeQuality.taaEnabled ||
      this.activeQuality.motionBlurEnabled ||
      this.activeQuality.dofEnabled ||
      this.activeQuality.colorLutEnabled
    ) {
      this.ensureStage5PostFxLoaded();
    }

    if (prevShadowsEnabled !== this.renderer.shadowMap.enabled) {
      this.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh || !mesh.material) return;
        if (Array.isArray(mesh.material)) {
          for (let i = 0; i < mesh.material.length; i++) mesh.material[i].needsUpdate = true;
        } else {
          mesh.material.needsUpdate = true;
        }
      });
    }

    if (this.composer) {
      const effW = Math.max(64, Math.floor(this.viewW * pr));
      const effH = Math.max(64, Math.floor(this.viewH * pr));
      if (this.sceneDepthTex?.image) {
        this.sceneDepthTex.image.width = effW;
        this.sceneDepthTex.image.height = effH;
      }
      this.sceneRenderTarget?.setSize(effW, effH);
      this.composer.setPixelRatio(pr);
      this.composer.setSize(this.viewW, this.viewH);
      this.postFx?.resize(this.viewW, this.viewH, pr);
    }
    if (this.madrasCity) {
      this.madrasCity.farHorizonGroup.visible =
        this.activeQuality.farHorizonEnabled && !this.chennaiMacroMode;
    }
    this.textureBudget.setBudgetMb(this.activeQuality.textureMemoryBudgetMb);
    this.atmosphereFx.setConfig({
      rainSplashesEnabled: this.activeQuality.rainSplashesEnabled && !this.isSoftwareGl,
      maxRainSplashes: this.isSoftwareGl ? 0 : this.activeQuality.maxRainSplashes,
      coastalMistEnabled: this.activeQuality.coastalMistEnabled && !this.isSoftwareGl,
      lightningBoltsEnabled: this.activeQuality.lightningBoltsEnabled && !this.isSoftwareGl,
    });
    this.chunkStreamer.setQuality(
      this.activeQuality.chunkLoadRadius,
      this.activeQuality.terrainSegmentsPerChunk,
      this.activeQuality.shadowsEnabled && !this.isSoftwareGl,
      this.activeQuality.chunkHlodRadius,
      this.activeQuality.modularBuildingDetailEnabled,
      this.activeQuality.streetPropsDensity,
      this.activeQuality.terrainDetailNormalsEnabled
    );
  }

  private buildStaticCity(): void {
    const cast = !this.isSoftwareGl;

    // 1. Subdivided Realistic Animated Coastal Ocean extending seamlessly across the 1.54 km coast & horizon
    const oceanGeo = this.trackGeo(new THREE.PlaneGeometry(36000, 36000, 112, 112));
    oceanGeo.rotateX(-Math.PI / 2);
    const ocean = new THREE.Mesh(oceanGeo, this.materials.oceanMat);
    ocean.position.set(WORLD_WIDTH * 0.5, -2.5, WORLD_HEIGHT * 0.5);
    ocean.receiveShadow = true;
    this.scene.add(ocean);

    // 2. Harbour Row Concrete Seawall Ledge + Instanced Coastal Bollards along migrated core shore
    const coreMinX = CORE_CITY_BOUNDS.minX;
    const coreMinY = CORE_CITY_BOUNDS.minY;
    const harbourSeawallW = Math.max(400, (CORE_CITY_BOUNDS.minX + 2600) - coreMinX);
    const southWallGeo = this.trackGeo(new THREE.BoxGeometry(harbourSeawallW, 14, 22));
    const southWall = new THREE.Mesh(southWallGeo, this.materials.seawallMat);
    const swX = coreMinX + harbourSeawallW * 0.5;
    southWall.position.set(swX, getGroundHeight(swX, SEA_START_Y - 12) - 4.5, SEA_START_Y - 12);
    southWall.receiveShadow = true;
    this.scene.add(southWall);

    // Instanced concrete coastal bollards along the core Marina promenade
    const bollardPts: Array<[number, number]> = [];
    for (let x = coreMinX + 220; x < BAY_EAST_X - 40; x += 110) {
      bollardPts.push([x, SEA_START_Y - 22]);
    }
    for (let z = coreMinY + 220; z < SEA_START_Y - 40; z += 110) {
      bollardPts.push([BAY_EAST_X - 22, z]);
    }
    if (bollardPts.length > 0) {
      const bollGeo = this.trackGeo(new THREE.CylinderGeometry(2.0, 2.4, 9.5, 8));
      bollGeo.translate(0, 4.75, 0);
      const bollInst = new THREE.InstancedMesh(bollGeo, this.materials.concreteDetailMat, bollardPts.length);
      bollardPts.forEach(([bx, bz], idx) => {
        _dummy.position.set(bx, getGroundHeight(bx, bz) + 0.4, bz);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        bollInst.setMatrixAt(idx, _dummy.matrix);
      });
      bollInst.instanceMatrix.needsUpdate = true;
      bollInst.computeBoundingSphere();
      this.scene.add(bollInst);
    }

    // 3. Hand-Authored Core Curbs, Wet Puddle-Mapped Monsoon Roads & Zebra Crosswalks (terrain-conformed)
    const hRoads = CORE_ROADS.filter((r) => r.orientation === 'h');
    const vRoads = CORE_ROADS.filter((r) => r.orientation === 'v');

    for (const r of CORE_ROADS) {
      const rCx = r.x + r.w / 2;
      const rCz = r.y + r.h / 2;
      const segX = r.orientation === 'h' ? Math.max(4, Math.ceil(r.w / 160)) : 2;
      const segZ = r.orientation === 'v' ? Math.max(4, Math.ceil(r.h / 160)) : 2;

      const curbGeo = this.trackGeo(new THREE.PlaneGeometry(r.w + 26, r.h + 26, segX, segZ));
      curbGeo.rotateX(-Math.PI / 2);
      const cPos = curbGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < cPos.count; i++) {
        const wx = rCx + cPos.getX(i);
        const wz = rCz + cPos.getZ(i);
        cPos.setY(i, getGroundHeight(wx, wz) + 0.48);
      }
      curbGeo.computeVertexNormals();
      const cUv = curbGeo.attributes.uv;
      const cRepX = Math.max(1, (r.w + 26) / 48);
      const cRepY = Math.max(1, (r.h + 26) / 48);
      for (let i = 0; i < cUv.count; i++) {
        cUv.setXY(i, cUv.getX(i) * cRepX, cUv.getY(i) * cRepY);
      }
      const curb = new THREE.Mesh(curbGeo, this.materials.curbMat);
      curb.position.set(rCx, 0, rCz);
      curb.receiveShadow = true;
      this.scene.add(curb);

      const roadGeo = this.trackGeo(new THREE.PlaneGeometry(r.w, r.h, segX, segZ));
      roadGeo.rotateX(-Math.PI / 2);
      const rPos = roadGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < rPos.count; i++) {
        const wx = rCx + rPos.getX(i);
        const wz = rCz + rPos.getZ(i);
        rPos.setY(i, getGroundHeight(wx, wz) + 0.92);
      }
      roadGeo.computeVertexNormals();
      const uv = roadGeo.attributes.uv;
      const repX = r.orientation === 'h' ? Math.max(1, r.w / 160) : 1;
      const repY = r.orientation === 'v' ? Math.max(1, r.h / 160) : 1;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, uv.getX(i) * repX, uv.getY(i) * repY);
      }
      const roadMesh = new THREE.Mesh(
        roadGeo,
        r.orientation === 'h' ? this.materials.roadMatH : this.materials.roadMatV
      );
      roadMesh.position.set(rCx, 0, rCz);
      roadMesh.receiveShadow = true;
      this.scene.add(roadMesh);
    }

    // Pedestrian Zebra Crosswalks on ALL 4 sides of Core H/V road intersections
    const cwGeo = this.trackGeo(new THREE.PlaneGeometry(24, 96));
    cwGeo.rotateX(-Math.PI / 2);
    const cwMatrices: THREE.Matrix4[] = [];
    for (const hr of hRoads) {
      for (const vr of vRoads) {
        const ix = vr.x + vr.w / 2;
        const iz = hr.y + hr.h / 2;
        if (ix >= hr.x && ix <= hr.x + hr.w && iz >= vr.y && iz <= vr.y + vr.h) {
          // West & East crosswalks across horizontal road
          _dummy.position.set(vr.x - 16, getGroundHeight(vr.x - 16, iz) + 1.05, iz);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.set(1, 1, hr.h / 96);
          _dummy.updateMatrix();
          cwMatrices.push(_dummy.matrix.clone());

          _dummy.position.set(vr.x + vr.w + 16, getGroundHeight(vr.x + vr.w + 16, iz) + 1.05, iz);
          _dummy.updateMatrix();
          cwMatrices.push(_dummy.matrix.clone());

          // North & South crosswalks across vertical road
          _dummy.position.set(ix, getGroundHeight(ix, hr.y - 16) + 1.05, hr.y - 16);
          _dummy.rotation.set(0, Math.PI / 2, 0);
          _dummy.scale.set(1, 1, vr.w / 96);
          _dummy.updateMatrix();
          cwMatrices.push(_dummy.matrix.clone());

          _dummy.position.set(ix, getGroundHeight(ix, hr.y + hr.h + 16) + 1.05, hr.y + hr.h + 16);
          _dummy.updateMatrix();
          cwMatrices.push(_dummy.matrix.clone());
        }
      }
    }
    if (cwMatrices.length > 0) {
      const cwInst = new THREE.InstancedMesh(cwGeo, this.materials.crosswalkMat, cwMatrices.length);
      cwMatrices.forEach((m, i) => cwInst.setMatrixAt(i, m));
      cwInst.instanceMatrix.needsUpdate = true;
      cwInst.computeBoundingSphere();
      this.scene.add(cwInst);
    }

    // 4. Multi-Layer Realistic 3D Core Architecture (Podiums, Normal-Mapped Towers, Cornices, Rooftop Penthouses & Neon)
    const acPositions: Array<{ x: number; y: number; z: number }> = [];
    const tankPositions: Array<{ x: number; y: number; z: number }> = [];
    const penthousePositions: Array<{ x: number; y: number; z: number; sx: number; sz: number }> = [];
    const awningPositions: Array<{ x: number; y: number; z: number; w: number; rotY: number; color: number }> = [];
    const planterPositions: Array<{ x: number; y: number; z: number }> = [];

    for (let bIdx = 0; bIdx < CORE_BUILDINGS.length; bIdx++) {
      const b = CORE_BUILDINGS[bIdx];
      const h = 82 + b.heightOffset * 4.6;
      const cx = b.x + b.w / 2;
      const cz = b.y + b.h / 2;
      const groundY = getGroundHeight(cx, cz);

      // Ground-floor Madras shopfront commercial podium (tiled shutter UVs, embedded 14 wu into slopes)
      const podH = 22;
      const embed = 14;
      const podGeo = this.trackGeo(new THREE.BoxGeometry(b.w + 2.5, podH + embed, b.h + 2.5));
      const pUv = podGeo.attributes.uv;
      const pNorm = podGeo.attributes.normal;
      for (let i = 0; i < pUv.count; i++) {
        const nx = Math.abs(pNorm.getX(i));
        const ny = Math.abs(pNorm.getY(i));
        if (ny < 0.5) {
          const spanW = nx > 0.5 ? b.h : b.w;
          pUv.setXY(i, pUv.getX(i) * Math.max(1, Math.round(spanW / 54)), pUv.getY(i));
        }
      }
      const canUpgradeCoreWithGlb = b.id !== 'lighthouse';
      const buildingTarget: THREE.Object3D = canUpgradeCoreWithGlb ? new THREE.Group() : this.scene;

      const podMesh = new THREE.Mesh(podGeo, this.materials.podiumMat);
      podMesh.position.set(cx, groundY - embed + (podH + embed) / 2, cz);
      podMesh.castShadow = cast;
      podMesh.receiveShadow = true;
      buildingTarget.add(podMesh);

      // Projecting first-floor architectural cornice band
      const bandGeo = this.trackGeo(new THREE.BoxGeometry(b.w + 6, 3.4, b.h + 6));
      const bandMesh = new THREE.Mesh(bandGeo, this.materials.concreteDetailMat);
      bandMesh.position.set(cx, groundY + podH + 1.5, cz);
      buildingTarget.add(bandMesh);

      // Upper main architectural tower with paired Albedo + Normal + Roughness + Emissive maps
      const upperH = Math.max(36, h - podH);
      const bGeo = this.trackGeo(new THREE.BoxGeometry(b.w, upperH, b.h));
      const sideMat = this.materials.facadeMats[b.district];
      const roofMat = this.materials.roofMats[b.district];

      const uvAttr = bGeo.attributes.uv;
      const normAttr = bGeo.attributes.normal;
      for (let i = 0; i < uvAttr.count; i++) {
        const nx = Math.abs(normAttr.getX(i));
        const ny = Math.abs(normAttr.getY(i));
        if (ny < 0.5) {
          const spanW = nx > 0.5 ? b.h : b.w;
          uvAttr.setXY(
            i,
            uvAttr.getX(i) * Math.max(1, Math.round(spanW / 86)),
            uvAttr.getY(i) * Math.max(1, Math.round(upperH / 76))
          );
        }
      }

      const bMesh = new THREE.Mesh(bGeo, [sideMat, sideMat, roofMat, roofMat, sideMat, sideMat]);
      bMesh.position.set(cx, groundY + podH + upperH / 2, cz);
      bMesh.castShadow = cast;
      bMesh.receiveShadow = true;
      buildingTarget.add(bMesh);

      // Rooftop concrete parapet lip
      const paraGeo = this.trackGeo(new THREE.BoxGeometry(b.w + 5, 5.2, b.h + 5));
      const para = new THREE.Mesh(paraGeo, this.materials.concreteDetailMat);
      para.position.set(cx, groundY + h + 1.8, cz);
      buildingTarget.add(para);

      if (canUpgradeCoreWithGlb) {
        const grp = buildingTarget as THREE.Group;
        grp.name = `core_fallback_${b.id}`;
        this.scene.add(grp);
        const assign = resolveBuildingCustomAssignment(b, ROADS, bIdx);
        this.coreBuildingUpgradeSlots.push({
          b,
          bIdx,
          assetId: assign.assetId,
          fallbackGroup: grp,
          replaced: false,
        });
      }

      // Rooftop mechanicals & shop awnings only for non-GLB buildings so nothing floats on 3D roofs
      if (!canUpgradeCoreWithGlb && b.w >= 110 && b.h >= 72) {
        acPositions.push({ x: b.x + 28, y: groundY + h + 8.5, z: b.y + 28 });
        tankPositions.push({ x: b.x + b.w - 30, y: groundY + h + 12, z: b.y + 30 });
        if (b.w >= 150 && b.h >= 100) {
          penthousePositions.push({
            x: cx,
            y: groundY + h + 11.5,
            z: cz,
            sx: Math.min(48, b.w * 0.28),
            sz: Math.min(42, b.h * 0.28),
          });
        }
      }

      if (!canUpgradeCoreWithGlb && (b.isTeaStall || b.neonSign || bIdx % 2 === 0)) {
        const awColor = b.isTeaStall
          ? 0xa63c2e
          : b.district === 'film_street'
            ? 0x26486e
            : b.district === 'old_town'
              ? 0x8f5129
              : 0x285449;
        awningPositions.push({
          x: cx,
          y: groundY + 19.5,
          z: b.y + b.h + 5.5,
          w: Math.min(b.w * 0.72, 110),
          rotY: 0,
          color: awColor,
        });
      }
      if (b.w >= 95 && bIdx % 2 === 1) {
        planterPositions.push(
          { x: b.x + 12, y: getGroundHeight(b.x + 12, b.y + b.h + 11), z: b.y + b.h + 11 },
          { x: b.x + b.w - 12, y: getGroundHeight(b.x + b.w - 12, b.y + b.h + 11), z: b.y + b.h + 11 }
        );
      }

      // Glowing 1987 Dual-Script Neon Sign mounted inside a dark steel lightbox frame
      if (b.neonSign) {
        const sign = b.neonSign;
        const signTex = this.materials.createNeonSignTexture(sign.text, sign.subText, sign.color);
        const signW = Math.min(Math.max(94, sign.text.length * 8.5), Math.max(b.w, b.h) * 0.9);
        const signH = sign.subText ? 26 : 19;

        const signGroup = new THREE.Group();
        const boxGeo = this.trackGeo(new THREE.BoxGeometry(signW + 4, signH + 4, 4.2));
        const boxMesh = new THREE.Mesh(boxGeo, this.materials.podiumMat);
        boxMesh.position.z = -2.2;

        const faceGeo = this.trackGeo(new THREE.PlaneGeometry(signW, signH));
        const signMat = this.trackMat(
          new THREE.MeshStandardMaterial({
            map: signTex,
            emissive: 0xffffff,
            emissiveMap: signTex,
            emissiveIntensity: 1.45,
            roughness: 0.2,
            metalness: 0.1,
          })
        );
        const faceMesh = new THREE.Mesh(faceGeo, signMat);
        signGroup.add(boxMesh, faceMesh);

        const sy = canUpgradeCoreWithGlb
          ? groundY + Math.min(48, Math.max(24, Math.min(b.w, b.h) * 0.25))
          : groundY + Math.min(h - 18, Math.max(38, h * 0.52));
        const pad = canUpgradeCoreWithGlb ? 5.5 : 4.6;
        if (sign.side === 'top') {
          signGroup.position.set(cx, sy, b.y - pad);
          signGroup.rotation.y = Math.PI;
        } else if (sign.side === 'left') {
          signGroup.position.set(b.x - pad, sy, cz);
          signGroup.rotation.y = -Math.PI / 2;
        } else if (sign.side === 'right') {
          signGroup.position.set(b.x + b.w + pad, sy, cz);
          signGroup.rotation.y = Math.PI / 2;
        } else {
          signGroup.position.set(cx, sy, b.y + b.h + pad);
        }
        this.scene.add(signGroup);
        this.neonSignMats.push({ mat: signMat, seed: b.x * 0.13 + b.y * 0.07 });
      }
    }

    // Instanced Rooftop Mechanicals & Street Awnings
    if (acPositions.length > 0) {
      const acGeo = this.trackGeo(new THREE.BoxGeometry(18, 11, 15));
      const acMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x6f7c87, roughness: 0.55, metalness: 0.48 })
      );
      const acInst = new THREE.InstancedMesh(acGeo, acMat, acPositions.length);
      acPositions.forEach((p, idx) => {
        _dummy.position.set(p.x, p.y, p.z);
        _dummy.rotation.set(0, (idx % 4) * (Math.PI / 2), 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        acInst.setMatrixAt(idx, _dummy.matrix);
      });
      acInst.instanceMatrix.needsUpdate = true;
      acInst.computeBoundingSphere();
      this.scene.add(acInst);
    }
    if (tankPositions.length > 0) {
      const tankGeo = this.trackGeo(new THREE.CylinderGeometry(11, 11, 19, 12));
      const tankMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x3b5970, roughness: 0.48, metalness: 0.35 })
      );
      const tankInst = new THREE.InstancedMesh(tankGeo, tankMat, tankPositions.length);
      tankPositions.forEach((p, idx) => {
        _dummy.position.set(p.x, p.y, p.z);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        tankInst.setMatrixAt(idx, _dummy.matrix);
      });
      tankInst.instanceMatrix.needsUpdate = true;
      tankInst.computeBoundingSphere();
      this.scene.add(tankInst);
    }
    if (penthousePositions.length > 0) {
      const phGeo = this.trackGeo(new THREE.BoxGeometry(1, 18, 1));
      const phInst = new THREE.InstancedMesh(phGeo, this.materials.concreteDetailMat, penthousePositions.length);
      penthousePositions.forEach((p, idx) => {
        _dummy.position.set(p.x, p.y, p.z);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(p.sx, 1, p.sz);
        _dummy.updateMatrix();
        phInst.setMatrixAt(idx, _dummy.matrix);
      });
      phInst.instanceMatrix.needsUpdate = true;
      phInst.computeBoundingSphere();
      this.scene.add(phInst);
    }
    if (awningPositions.length > 0) {
      const awGeo = this.trackGeo(new THREE.BoxGeometry(1, 1.8, 12));
      const awMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0.05 })
      );
      const awInst = new THREE.InstancedMesh(awGeo, awMat, awningPositions.length);
      awningPositions.forEach((a, idx) => {
        _dummy.position.set(a.x, a.y, a.z);
        _dummy.rotation.set(0.24, a.rotY, 0);
        _dummy.scale.set(a.w, 1, 1);
        _dummy.updateMatrix();
        awInst.setMatrixAt(idx, _dummy.matrix);
        _color.setHex(a.color);
        awInst.setColorAt(idx, _color);
      });
      awInst.instanceMatrix.needsUpdate = true;
      if (awInst.instanceColor) awInst.instanceColor.needsUpdate = true;
      awInst.computeBoundingSphere();
      this.scene.add(awInst);
    }
    if (planterPositions.length > 0 && !this.isSoftwareGl) {
      const boxGeo = this.trackGeo(new THREE.BoxGeometry(14, 7.5, 10));
      const boxMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x7a6855, roughness: 0.9, metalness: 0.02 })
      );
      const shrubGeo = this.trackGeo(new THREE.IcosahedronGeometry(6.8, 1));
      const shrubMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x2c6139, roughness: 0.86, metalness: 0.02 })
      );
      const boxInst = new THREE.InstancedMesh(boxGeo, boxMat, planterPositions.length);
      const shrubInst = new THREE.InstancedMesh(shrubGeo, shrubMat, planterPositions.length);
      boxInst.receiveShadow = true;
      shrubInst.castShadow = cast;
      planterPositions.forEach((p, idx) => {
        _dummy.position.set(p.x, p.y + 3.8, p.z);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        boxInst.setMatrixAt(idx, _dummy.matrix);

        _dummy.position.set(p.x, p.y + 9.2, p.z);
        _dummy.rotation.set(0, idx * 1.1, 0);
        _dummy.scale.set(1.15, 0.82, 0.95);
        _dummy.updateMatrix();
        shrubInst.setMatrixAt(idx, _dummy.matrix);
      });
      boxInst.instanceMatrix.needsUpdate = true;
      shrubInst.instanceMatrix.needsUpdate = true;
      boxInst.computeBoundingSphere();
      shrubInst.computeBoundingSphere();
      this.scene.add(boxInst, shrubInst);
    }

    // 5. Realistic Curved Coconut Palm Trees in Core Districts (Procedural palms streamed per chunk)
    if (CORE_PALM_TREES.length > 0) {
      const palmGeos = createCurvedPalmGeometries();
      this.trackGeo(palmGeos.trunkGeo);
      this.trackGeo(palmGeos.crownGeo);
      this.trackGeo(palmGeos.coconutGeo);

      const trunkMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x6b523e, roughness: 0.92, metalness: 0.02 })
      );
      const crownMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.65,
          metalness: 0.04,
          side: THREE.DoubleSide,
        })
      );
      const cocoMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x4d351f, roughness: 0.85, metalness: 0.03 })
      );

      // Stage 3: Patch GPU monsoon wind bend onto trunk, coconuts & crown before CSM compilation
      patchWindFoliageMaterial(trunkMat, this.windFoliageUniforms, false);
      patchWindFoliageMaterial(crownMat, this.windFoliageUniforms, true);
      patchWindFoliageMaterial(cocoMat, this.windFoliageUniforms, false);

      const trunkInst = new THREE.InstancedMesh(palmGeos.trunkGeo, trunkMat, CORE_PALM_TREES.length);
      const crownInst = new THREE.InstancedMesh(palmGeos.crownGeo, crownMat, CORE_PALM_TREES.length);
      const cocoInst = new THREE.InstancedMesh(palmGeos.coconutGeo, cocoMat, CORE_PALM_TREES.length);
      trunkInst.castShadow = cast;
      crownInst.castShadow = cast;

      CORE_PALM_TREES.forEach((palm, idx) => {
        const s = 0.85 + (palm.r / 24) * 0.32;
        const yaw = (idx * 2.17 + palm.x * 0.01) % (Math.PI * 2);
        _dummy.position.set(palm.x, getGroundHeight(palm.x, palm.y), palm.y);
        _dummy.rotation.set(0, yaw, 0);
        _dummy.scale.set(s, s, s);
        _dummy.updateMatrix();
        trunkInst.setMatrixAt(idx, _dummy.matrix);
        crownInst.setMatrixAt(idx, _dummy.matrix);
        cocoInst.setMatrixAt(idx, _dummy.matrix);
        _color.setHex(idx % 3 === 0 ? 0x265c34 : idx % 3 === 1 ? 0x2f6939 : 0x1f4f2d);
        crownInst.setColorAt(idx, _color);
      });
      trunkInst.instanceMatrix.needsUpdate = true;
      crownInst.instanceMatrix.needsUpdate = true;
      cocoInst.instanceMatrix.needsUpdate = true;
      if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
      trunkInst.computeBoundingSphere();
      crownInst.computeBoundingSphere();
      cocoInst.computeBoundingSphere();
      this.scene.add(trunkInst, crownInst, cocoInst);
    }

    // 6. Realistic Galvanized Cobra-Head Streetlamps in Core Districts (Procedural lamps streamed per chunk)
    if (CORE_STREET_LAMPS.length > 0) {
      const lampGeos = createCobraStreetlampGeometries();
      this.trackGeo(lampGeos.poleGeo);
      this.trackGeo(lampGeos.armGeo);
      this.trackGeo(lampGeos.housingGeo);
      this.trackGeo(lampGeos.lensGeo);

      const poleMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x4b5763, roughness: 0.42, metalness: 0.78 })
      );
      const housingMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x2c353d, roughness: 0.52, metalness: 0.65 })
      );
      this.lampLensMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xfff0cc,
          emissive: 0xffc66e,
          emissiveIntensity: 2.2,
          roughness: 0.15,
        })
      );

      const poolGeo = this.trackGeo(new THREE.PlaneGeometry(92, 92));
      poolGeo.rotateX(-Math.PI / 2);
      this.lampPoolMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          map: this.materials.lampPoolTex,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      );

      const poleInst = new THREE.InstancedMesh(lampGeos.poleGeo, poleMat, CORE_STREET_LAMPS.length);
      const armInst = new THREE.InstancedMesh(lampGeos.armGeo, poleMat, CORE_STREET_LAMPS.length);
      const housingInst = new THREE.InstancedMesh(lampGeos.housingGeo, housingMat, CORE_STREET_LAMPS.length);
      const lensInst = new THREE.InstancedMesh(lampGeos.lensGeo, this.lampLensMat, CORE_STREET_LAMPS.length);
      const poolInst = new THREE.InstancedMesh(poolGeo, this.lampPoolMat, CORE_STREET_LAMPS.length);

      CORE_STREET_LAMPS.forEach((lamp, idx) => {
        const gy = getGroundHeight(lamp.x, lamp.y);
        // Point mast arm cleanly out toward the road
        const yaw = (idx % 2 === 0 ? 0 : Math.PI) + ((idx % 4) >= 2 ? Math.PI / 2 : 0);
        _dummy.position.set(lamp.x, gy, lamp.y);
        _dummy.rotation.set(0, yaw, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        poleInst.setMatrixAt(idx, _dummy.matrix);
        armInst.setMatrixAt(idx, _dummy.matrix);
        housingInst.setMatrixAt(idx, _dummy.matrix);
        lensInst.setMatrixAt(idx, _dummy.matrix);

        // Ground light pool centered under the cantilevered luminaire head
        const poolX = lamp.x + Math.cos(-yaw) * 18;
        const poolZ = lamp.y + Math.sin(-yaw) * 18;
        _dummy.position.set(poolX, getGroundHeight(poolX, poolZ) + 1.08, poolZ);
        _dummy.rotation.set(0, 0, 0);
        _dummy.updateMatrix();
        poolInst.setMatrixAt(idx, _dummy.matrix);

        _color.setHex(parseHex(lamp.color, 0xffb35c));
        poolInst.setColorAt(idx, _color);
      });

      poleInst.instanceMatrix.needsUpdate = true;
      armInst.instanceMatrix.needsUpdate = true;
      housingInst.instanceMatrix.needsUpdate = true;
      lensInst.instanceMatrix.needsUpdate = true;
      poolInst.instanceMatrix.needsUpdate = true;
      if (poolInst.instanceColor) poolInst.instanceColor.needsUpdate = true;
      poleInst.computeBoundingSphere();
      armInst.computeBoundingSphere();
      housingInst.computeBoundingSphere();
      lensInst.computeBoundingSphere();
      poolInst.computeBoundingSphere();
      this.scene.add(poleInst, armInst, housingInst, lensInst, poolInst);
    }

    // 7. Stunt Ramps (Concrete/steel angled stunt wedges with hazard chevrons)
    for (const ramp of STUNT_RAMPS) {
      const shape = new THREE.Shape();
      shape.moveTo(-ramp.length / 2, 0);
      shape.lineTo(ramp.length / 2, 0);
      shape.lineTo(ramp.length / 2, 16);
      shape.closePath();
      const geo = this.trackGeo(
        new THREE.ExtrudeGeometry(shape, { depth: ramp.width, bevelEnabled: true, bevelSize: 0.4, bevelThickness: 0.4 })
      );
      geo.translate(0, 0, -ramp.width / 2);
      const mat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xd97b29,
          emissive: 0x7a3808,
          emissiveIntensity: 0.32,
          roughness: 0.58,
          metalness: 0.35,
        })
      );
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(ramp.x, getGroundHeight(ramp.x, ramp.y) + 0.85, ramp.y);
      mesh.rotation.y = -ramp.angle;
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      this.rampMats.push({ id: ramp.id, mat });
    }

    // 8. Spinning Golden 1987 Film Reels
    const reelGeo = this.trackGeo(new THREE.TorusGeometry(8.5, 2.4, 10, 20));
    const reelMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffd166,
        emissive: 0xff9e3d,
        emissiveIntensity: 1.15,
        roughness: 0.2,
        metalness: 0.92,
      })
    );
    for (const reel of FILM_REELS) {
      const baseY = getGroundHeight(reel.x, reel.y) + 18;
      const mesh = new THREE.Mesh(reelGeo, reelMat);
      mesh.position.set(reel.x, baseY, reel.y);
      this.scene.add(mesh);
      this.reelMeshes.push({ id: reel.id, mesh, baseY });
    }

    // 9. Shop & Safehouse Ground Markers
    const shopRingGeo = this.trackGeo(new THREE.RingGeometry(18, 24, 24));
    shopRingGeo.rotateX(-Math.PI / 2);
    for (const shop of SHOPS) {
      const mat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: parseHex(shop.accent, 0x00e5ff),
          transparent: true,
          opacity: 0.65,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      const ring = new THREE.Mesh(shopRingGeo, mat);
      ring.position.set(shop.x, getGroundHeight(shop.x, shop.y) + 1.25, shop.y);
      this.scene.add(ring);
      this.shopRings.push({ mesh: ring, x: shop.x, z: shop.y });
    }

    // 10. Hanging Old Town Laundry Lines
    const linePts: number[] = [];
    for (const line of LAUNDRY_LINES) {
      const y1 = getGroundHeight(line.x1, line.y1) + 56;
      const y2 = getGroundHeight(line.x2, line.y2) + 56;
      linePts.push(line.x1, y1, line.y1, line.x2, y2, line.y2);
    }
    if (linePts.length > 0) {
      const lGeo = this.trackGeo(new THREE.BufferGeometry());
      lGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePts, 3));
      const lMat = this.trackMat(
        new THREE.LineBasicMaterial({ color: 0xc2cfd6, transparent: true, opacity: 0.42 })
      );
      this.scene.add(new THREE.LineSegments(lGeo, lMat));
    }

    // 11. Marina Lighthouse Landmark
    const lh = LANDMARKS.lighthouse;
    if (lh) {
      this.lighthouseRig = this.models.createLighthouse();
      const lhZ = lh.y + 38;
      this.lighthouseRig.group.position.set(lh.x, Math.max(0, getGroundHeight(lh.x, lhZ)), lhZ);
      this.scene.add(this.lighthouseRig.group);
    }

    // 12. 1987 Madras Modular Architectural Landmarks, Indo-Saracenic Domes, LIC Tower,
    // Mylapore Gopuram, Cinema Hoardings, Harbour Cranes, Catenary Wires & Coastal Crows
    this.madrasCity = buildMadrasArchitecturalDetails(
      this.scene,
      this.materials,
      cast,
      (g) => this.trackGeo(g),
      (m) => this.trackMat(m)
    );
    this.madrasCity.farHorizonGroup.visible = this.activeQuality.farHorizonEnabled;

    // 13. 1987 Madras Street Life (Chai Kadai tea stalls, Pallavan bus stops, stray cows, beach kites)
    this.madrasStreetLife = buildMadrasStreetLife(
      this.scene,
      cast,
      (g) => this.trackGeo(g),
      (m) => this.trackMat(m)
    );

    // 14. Static Distant InstancedMesh Marina Promenade & Bazaar Crowd (48 onlookers in 3 draw calls!)
    this.buildStaticInstancedCrowd(cast);

    // 15. Custom 3D Models World Integration (Temple, Railway, Live Electric Train, Bridges, Tunnel, Gas Bay, Armory)
    this.customWorld = createCustomWorldController(
      this.scene,
      this.modelRegistry,
      this.csmRig,
      cast,
      (g) => this.trackGeo(g),
      (m) => this.trackMat(m)
    );
  }

  private buildStaticInstancedCrowd(castShadow: boolean): void {
    const spots: Array<{ x: number; z: number; yaw: number; seed: number }> = [];
    // Core Marina Beach promenade sea-wall strollers & onlookers (facing Bay of Bengal)
    for (let i = 0; i < 30; i++) {
      const px = CORE_CITY_BOUNDS.minX + 420 + i * 118 + ((i * 37) % 28);
      if (px > BAY_EAST_X - 110) continue;
      spots.push({
        x: px,
        z: SEA_START_Y - 30 - ((i * 19) % 16),
        yaw: Math.PI * 0.5 + (((i * 23) % 10) - 5) * 0.14,
        seed: 7000 + i * 17,
      });
    }
    // East Bay promenade & Old Town bazaar edge clusters
    for (let i = 0; i < 18; i++) {
      const pz = CORE_CITY_BOUNDS.minY + 420 + i * 145 + ((i * 29) % 24);
      if (pz > SEA_START_Y - 120) continue;
      spots.push({
        x: BAY_EAST_X - 32 - ((i * 13) % 14),
        z: pz,
        yaw: (((i * 31) % 10) - 5) * 0.2,
        seed: 8100 + i * 23,
      });
    }
    if (spots.length === 0) return;

    const legsGeo = this.trackGeo(new THREE.CylinderGeometry(2.4, 2.7, 10.6, 8));
    legsGeo.translate(0, 5.3, 0);
    const torsoGeo = this.trackGeo(new THREE.CylinderGeometry(3.4, 2.6, 8.2, 8));
    torsoGeo.scale(0.68, 1, 1.08);
    torsoGeo.translate(0, 14.7, 0);
    const headGeo = this.trackGeo(new THREE.SphereGeometry(1.75, 8, 6));
    headGeo.translate(0, 21.1, 0);

    const clothMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.9,
        metalness: 0.02,
        normalMap: this.materials.clothNormalMap,
        normalScale: new THREE.Vector2(0.5, 0.5),
      })
    );
    const skinMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, metalness: 0.01 })
    );

    const legsInst = new THREE.InstancedMesh(legsGeo, clothMat, spots.length);
    const torsoInst = new THREE.InstancedMesh(torsoGeo, clothMat, spots.length);
    const headInst = new THREE.InstancedMesh(headGeo, skinMat, spots.length);
    legsInst.castShadow = castShadow;
    torsoInst.castShadow = castShadow;
    legsInst.frustumCulled = false;
    torsoInst.frustumCulled = false;
    headInst.frustumCulled = false;

    spots.forEach((sp, idx) => {
      const v = resolveCharacterVariation(sp.seed, idx % 2 === 0 ? 'civilian_a' : 'civilian_b', false);
      _dummy.position.set(sp.x, getGroundHeight(sp.x, sp.z) + 0.9, sp.z);
      _dummy.rotation.set(0, sp.yaw, 0);
      _dummy.scale.setScalar(v.heightScale);
      _dummy.updateMatrix();
      legsInst.setMatrixAt(idx, _dummy.matrix);
      torsoInst.setMatrixAt(idx, _dummy.matrix);
      headInst.setMatrixAt(idx, _dummy.matrix);

      _color.setHex(v.pantsInt);
      legsInst.setColorAt(idx, _color);
      _color.setHex(v.shirtInt);
      torsoInst.setColorAt(idx, _color);
      _color.setHex(v.skinInt);
      headInst.setColorAt(idx, _color);
    });

    legsInst.instanceMatrix.needsUpdate = true;
    torsoInst.instanceMatrix.needsUpdate = true;
    headInst.instanceMatrix.needsUpdate = true;
    if (legsInst.instanceColor) legsInst.instanceColor.needsUpdate = true;
    if (torsoInst.instanceColor) torsoInst.instanceColor.needsUpdate = true;
    if (headInst.instanceColor) headInst.instanceColor.needsUpdate = true;
    this.scene.add(legsInst, torsoInst, headInst);
  }

  private initPools(): void {
    // High-visibility hot tracer bullets (HDR emissive blooms cleanly)
    const bulletGeo = this.trackGeo(new THREE.BoxGeometry(20, 1.4, 1.4));
    for (let i = 0; i < MAX_BULLETS; i++) {
      const mat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffe082,
          emissive: 0xffc145,
          emissiveIntensity: 2.6,
          roughness: 0.2,
        })
      );
      const mesh = new THREE.Mesh(bulletGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.bulletPool.push(mesh);
    }

    // Sparks / debris particles
    const partGeo = this.trackGeo(new THREE.SphereGeometry(2.8, 6, 6));
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const mat = this.trackMat(
        new THREE.MeshBasicMaterial({ color: 0xffb35c, transparent: true, opacity: 0.9 })
      );
      const mesh = new THREE.Mesh(partGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.particlePool.push(mesh);
    }

    // Realistic soft billowing tire/explosion smoke sprites
    for (let i = 0; i < 64; i++) {
      const smMat = this.trackMat(
        new THREE.SpriteMaterial({
          map: this.materials.smokeTex,
          color: 0xb8c0c9,
          transparent: true,
          opacity: 0.4,
          depthWrite: false,
        })
      );
      const sp = new THREE.Sprite(smMat);
      sp.visible = false;
      this.scene.add(sp);
      this.smokePool.push(sp);
    }

    // Realistic 3D tire skid marks on asphalt
    const skidGeo = this.trackGeo(new THREE.PlaneGeometry(1, 3.6));
    skidGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_SKIDS; i++) {
      const mat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x090b0e,
          transparent: true,
          opacity: 0.45,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        })
      );
      const mesh = new THREE.Mesh(skidGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.skidPool.push(mesh);
    }

    // 3D rain puddle splash ripples on wet streets
    const ripGeo = this.trackGeo(new THREE.PlaneGeometry(18, 18));
    ripGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_RIPPLES; i++) {
      const mat = this.trackMat(
        new THREE.MeshBasicMaterial({
          map: this.materials.rippleTex,
          transparent: true,
          opacity: 0.45,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      );
      const mesh = new THREE.Mesh(ripGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.ripplePool.push(mesh);
    }

    const fireGeo = this.trackGeo(new THREE.CylinderGeometry(0.85, 1.15, 18, 12, 1, true));
    fireGeo.translate(0, 9, 0);
    for (let i = 0; i < 12; i++) {
      const mat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xff6b2b,
          transparent: true,
          opacity: 0.55,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      const mesh = new THREE.Mesh(fireGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.firePool.push(mesh);
    }

    const thrownGeo = this.trackGeo(new THREE.SphereGeometry(4.0, 8, 6));
    for (let i = 0; i < 12; i++) {
      const mat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xff9e3d,
          emissive: 0xff6b1a,
          emissiveIntensity: 1.8,
          roughness: 0.3,
        })
      );
      const mesh = new THREE.Mesh(thrownGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.thrownPool.push(mesh);
    }

    const spikeBarGeo = this.trackGeo(new THREE.BoxGeometry(1, 2.5, 1));
    const spikeMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x263544, roughness: 0.35, metalness: 0.85 })
    );
    const hazardMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.45, metalness: 0.2 })
    );
    for (let i = 0; i < 10; i++) {
      const g = new THREE.Group();
      const bar = new THREE.Mesh(spikeBarGeo, spikeMat);
      bar.position.y = 1.5;
      const capL = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(5, 4, 8)), hazardMat);
      const capR = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(5, 4, 8)), hazardMat);
      g.add(bar, capL, capR);
      g.visible = false;
      this.scene.add(g);
      this.spikePool.push(g);
    }

    const bodyGeo = this.trackGeo(new THREE.CapsuleGeometry(3.2, 13, 4, 8));
    bodyGeo.rotateZ(Math.PI / 2);
    for (let i = 0; i < 24; i++) {
      const mat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x38434f, roughness: 0.85, transparent: true, opacity: 0.92 })
      );
      const mesh = new THREE.Mesh(bodyGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.bodyPool.push(mesh);
    }

    // Stealth vision cone pool
    const coneGeo = this.trackGeo(new THREE.CircleGeometry(1, 16, -0.54, 1.08));
    coneGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 16; i++) {
      const mat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x00e5ff,
          transparent: true,
          opacity: 0.2,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      const mesh = new THREE.Mesh(coneGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.stealthConePool.push(mesh);
    }

    const laserGeo = this.trackGeo(new THREE.BoxGeometry(440, 1.0, 1.0));
    laserGeo.translate(220, 0, 0);
    for (let i = 0; i < 8; i++) {
      const mat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xff2e54,
          transparent: true,
          opacity: 0.78,
        })
      );
      const mesh = new THREE.Mesh(laserGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.sniperBeamPool.push(mesh);
    }
  }

  public render(state: RenderWorldState, alpha: number): void {
    if (this.disposed) return;

    const now = typeof performance !== 'undefined' ? performance.now() * 0.001 : state.worldTime;
    const dt = this.lastRenderTime > 0 ? Math.min(0.05, Math.max(0.001, now - this.lastRenderTime)) : 1 / 60;
    this.lastRenderTime = now;
    this.smoothFrameMs = this.smoothFrameMs * 0.9 + dt * 1000 * 0.1;

    this.applyQualityPreset(state);

    const t = Math.max(0, Math.min(1, alpha));
    const env = state.environment;
    const reducedFlashing = Boolean(state.settings.reducedFlashing);
    const cbPalette = getAccessiblePalette(state.settings.colorblindMode);

    // 1. Update procedural PBR materials, ocean waves, physical Madras sky & solar lighting
    this.materials.updateEnvironmentMaterials(
      env.wetness,
      env.nightLightStrength,
      state.worldTime,
      env.clockHours
    );
    this.updateAtmosphereAndLights(state, t, dt);
    this.textureBudget.advanceFrame();
    if (this.chennaiMacroMode) {
      const fx =
        this.chennaiPlayable && !this.chennaiPlayable.overview && state.mode === 'PLAYING'
          ? this.chennaiPlayable.x
          : this.chennaiMacroTargetX;
      const fz =
        this.chennaiPlayable && !this.chennaiPlayable.overview && state.mode === 'PLAYING'
          ? this.chennaiPlayable.z
          : this.chennaiMacroTargetZ;
      this.chennaiMacro?.updateFocus(fx, fz);
      this.chennaiMacro?.updateAnimation(
        state.worldTime,
        env.nightLightStrength,
        this.fog.color.getHex(),
        { x: this.lastSunDirX, y: this.lastSunDirY, z: this.lastSunDirZ }
      );
    } else {
      this.chunkStreamer.update(this.lastFocusX, this.lastFocusZ, env.nightLightStrength);
      this.chennaiMacro?.updateFocus(this.lastFocusX, this.lastFocusZ);
    }

    // When 100+ NightCityLightSystem is active it renders wet-road decals for all lamps/neons;
    // keep the static lampPoolMat active on Low / Software-GL where nightCityLights is disabled.
    if (this.lampPoolMat) {
      this.lampPoolMat.opacity = this.activeQuality.nightCityLightsEnabled
        ? 0
        : env.nightLightStrength * (0.45 + env.wetness * 0.28);
    }
    if (this.lampLensMat) {
      const lampOn = Math.max(0, (env.nightLightStrength - 0.24) / 0.76);
      this.lampLensMat.emissiveIntensity = lampOn * 1.35;
    }
    if (this.bloomPass) {
      const nightGlow = Math.max(0, (env.nightLightStrength - 0.22) / 0.78);
      // High daytime threshold prevents sunlit clothing, cars, or wet asphalt from blooming white;
      // capped night strength keeps sirens & lamps as crisp coloured cores with soft halos.
      this.bloomPass.threshold = 1.38 - nightGlow * 0.22;
      this.bloomPass.radius = 0.36;
      this.bloomPass.strength =
        (0.04 + nightGlow * 0.18) * this.activeQuality.bloomStrengthScale;
    }

    // 2. Sync Realistic 3D Vehicles with Distance LODs, Suspension Pitch/Roll, Damage & RHD Drivers
    this.renderFrameIndex = (this.renderFrameIndex + 1) | 0;
    resetEntityLodCounters(this.entityLodCounters);

    const activeVehIds = new Set<number>();
    this.nightLights.beginFrame();
    const px = lerp(state.player.prevX, state.player.x, t);
    const py = lerp(state.player.prevY, state.player.y, t);
    this.lastPlayerX = px;
    this.lastPlayerZ = py;
    const lodRefX = state.mode === 'TITLE_DEMO' ? this.lastFocusX : px;
    const lodRefZ = state.mode === 'TITLE_DEMO' ? this.lastFocusZ : py;
    const lodScale = this.activeQuality.entityLodScale;
    const shadowsAllowed = this.activeQuality.shadowsEnabled && !this.isSoftwareGl;

    let playerVehSpeedRatio = 0;
    let playerVehElev = 0;
    let playerVehAngle = lerpAngle(state.player.prevAngle, state.player.angle, t);
    let playerVehVx = state.player.vx;
    let playerVehVy = state.player.vy;

    const wetParams = this.lastSolar
      ? computeWetSurfaceParams(env.weather, this.lastSolar)
      : null;
    const effectiveWetness = Math.max(env.wetness, wetParams?.wetness ?? 0);

    for (const v of state.vehicles) {
      activeVehIds.add(v.id);
      const vx = lerp(v.prevX, v.x, t);
      const vy = lerp(v.prevY, v.y, t);
      const vAngle = lerpAngle(v.prevAngle, v.angle, t);

      let rig = this.vehicleRigs.get(v.id);
      if (!rig || rig.kind !== v.kind) {
        if (rig) {
          this.scene.remove(rig.group);
          if (rig.glassClonedForDamage) rig.glassMat.dispose();
        }
        const archetype = resolveVehicleArchetype(v.kind, v.id);
        rig = this.modelRegistry.resolveSync(
          this.resolveVehicleGlbAssetId(v.kind, v.id, archetype),
          () => this.models.createVehicle(v.kind, !this.isSoftwareGl, v.id)
        );
        rig.prevAngle = vAngle;
        this.csmRig.setupObjectMaterials(rig.group);
        this.scene.add(rig.group);
        this.vehicleRigs.set(v.id, rig);
      }

      const isPlayerVeh = v.id === state.player.vehicleId;
      const dxLod = vx - lodRefX;
      const dzLod = vy - lodRefZ;
      const distSq = dxLod * dxLod + dzLod * dzLod;
      const lod = isPlayerVeh
        ? 0
        : evaluateEntityLod(distSq, 'vehicle', lodScale, rig.currentLod);
      recordEntityLod(this.entityLodCounters, lod);
      applyProceduralLodToRig(rig, lod, shadowsAllowed);
      if (lod === 3) {
        continue;
      }

      // Dynamic wet monsoon clearcoat reflection sheen on car bodies
      if (lod <= 1) {
        applyVehicleWetPaint(rig, effectiveWetness);
      }
      if (rig.glbRoot && (rig.glbRoot as THREE.LOD).isLOD) {
        (rig.glbRoot as THREE.LOD).update(this.camera);
      }

      const air = v.airTimer > 0 ? Math.sin((v.airTimer / 0.85) * Math.PI) : 0;
      const spec = VEHICLE_SPECS[v.kind];
      const spd = Math.hypot(v.vx, v.vy);
      const forwardSign = v.vx * Math.cos(vAngle) + v.vy * Math.sin(vAngle) >= -5 ? 1 : -1;
      const signedSpd = spd * forwardSign;
      const hpRatio = Math.max(0, Math.min(1, v.hp / Math.max(1, v.maxHp)));

      // Smooth swinging front door open/close driven by vehicle enter/exit timer
      const targetDoorOpen = (v.doorOpenTimer ?? 0) > 0 ? Math.min(1, (v.doorOpenTimer ?? 0) * 2.2) : 0;
      rig.doorOpenAmount = (rig.doorOpenAmount ?? 0) + (targetDoorOpen - (rig.doorOpenAmount ?? 0)) * Math.min(1, dt * 11);

      // Second-order spring-damper vehicle suspension & physical tyre kinematics (staggered cadence at LOD1/LOD2)
      if (isPlayerVeh || shouldUpdateEntityAnimation(lod, this.renderFrameIndex, v.id)) {
        const dtScaled = lod === 0 ? dt : lod === 1 ? dt * 2 : dt * 4;
        this.vehicleTyreStateScratch.steerAngle = v.steerAngle;
        this.vehicleTyreStateScratch.handbrakeActive = v.handbrakeActive;
        this.vehicleTyreStateScratch.tiresPopped = v.tiresPopped;
        this.vehicleTyreStateScratch.burnoutSpin = v.burnoutSpin;
        this.vehicleSuspension.applyToRig(
          v.id,
          rig,
          signedSpd,
          vAngle,
          hpRatio,
          Boolean(spec.isBoat),
          air > 0.05,
          state.worldTime,
          env.nightLightStrength,
          dtScaled,
          this.vehicleTyreStateScratch
        );
      }

      const waveY = spec.isBoat ? evaluateGerstnerWave(vx, vy, state.worldTime).height * 0.85 : 0;
      const baseElev = spec.isBoat ? -2.4 + waveY : getGroundHeight(vx, vy) + 0.06;
      const elev = baseElev + air * 52;

      rig.group.position.set(vx, elev, vy);
      if (!spec.isBoat && this.activeQuality.slopePitchRollEnabled && air <= 0.05) {
        const slope = getGroundPitchRoll(vx, vy, vAngle, _pitchRollScratch);
        rig.group.rotation.order = 'YZX';
        rig.group.rotation.set(slope.roll, -vAngle, slope.pitch);
      } else {
        rig.group.rotation.order = 'YZX';
        rig.group.rotation.set(0, -vAngle, air > 0.05 ? air * 0.24 : 0);
      }

      // Hit flash
      if (v.hitFlash > 0) {
        rig.chassisMat.emissive.setHex(0xffffff);
        rig.chassisMat.emissiveIntensity = 0.55;
      } else {
        rig.chassisMat.emissive.setHex(0x000000);
        rig.chassisMat.emissiveIntensity = 0;
      }

      // Progressive vehicle damage visuals + dusk/night headlight beams (quality-gated)
      const hlOn = env.nightLightStrength > 0.16;
      applyVehicleDamageVisuals(
        rig,
        hpRatio,
        state.worldTime,
        v.id,
        hlOn,
        this.activeQuality.vehicleDamageVisualsEnabled
      );

      // Seated Indian Right-Hand-Drive (RHD) driver silhouette at LOD0 on procedural fallback vehicles only
      const occupied = v.driverIsPlayer || v.isTraffic || v.isPolice;
      const showDriver =
        !rig.isGlbReplaced && this.activeQuality.seatedDriversEnabled && lod === 0 && occupied;
      rig.driverGroup.visible = showDriver;
      if (showDriver) {
        if (v.driverIsPlayer) {
          rig.driverShirtMat.color.copy(this.playerRig.baseShirtColor);
        } else {
          rig.driverShirtMat.color.setHex(rig.defaultDriverShirtHex);
        }
      }

      // Speedboat wake foam
      if (rig.wakeMesh) {
        rig.wakeMesh.visible = spd > 32;
        rig.wakeMesh.scale.set(0.65 + Math.min(1.8, spd / 190), 1, 0.85 + Math.min(0.6, spd / 240));
      }

      // Police siren strobe lights (capped emissive & radius so sirens read as crisp colored lamp heads)
      if (v.isPolice && rig.sirenRedMat && rig.sirenBlueMat) {
        const activeSiren = state.wantedLevel > 0 || v.driverIsPlayer;
        const phase = reducedFlashing ? 0.5 : Math.sin(v.sirenPhase);
        const redOn = activeSiren && phase >= 0;
        const blueOn = activeSiren && (reducedFlashing || phase < 0);
        rig.sirenRedMat.color.setHex(redOn ? cbPalette.sirenPrimaryHex : 0x3b1018);
        rig.sirenRedMat.emissive.setHex(redOn ? cbPalette.sirenPrimaryHex : 0x000000);
        rig.sirenRedMat.emissiveIntensity = redOn ? 1.15 : 0;
        rig.sirenBlueMat.color.setHex(blueOn ? cbPalette.sirenSecondaryHex : 0x0b263b);
        rig.sirenBlueMat.emissive.setHex(blueOn ? cbPalette.sirenSecondaryHex : 0x000000);
        rig.sirenBlueMat.emissiveIntensity = blueOn ? 1.15 : 0;

        if (
          activeSiren &&
          distSq < 760 * 760 &&
          Number.isFinite(vx) &&
          Number.isFinite(vy) &&
          Number.isFinite(elev)
        ) {
          this.nightLights.pushDynamicLight(
            vx,
            elev + 29,
            vy,
            blueOn && !redOn ? cbPalette.sirenSecondaryHex : cbPalette.sirenPrimaryHex,
            reducedFlashing ? 230 : 340,
            195,
            48,
            11,
            3.4,
            'siren'
          );
        }
      }

      if (isPlayerVeh) {
        playerVehSpeedRatio = Math.min(1, spd / Math.max(120, spec.maxSpeed));
        playerVehElev = elev;
        playerVehAngle = vAngle;
        playerVehVx = v.vx;
        playerVehVy = v.vy;

        // Real headlight illumination pool on the wet road ahead of the player's car at night!
        if (hlOn && !spec.isBoat && Number.isFinite(vx) && Number.isFinite(vy)) {
          const hlX = vx + Math.cos(vAngle) * 76;
          const hlZ = vy + Math.sin(vAngle) * 76;
          this.nightLights.pushDynamicLight(
            hlX,
            getGroundHeight(hlX, hlZ) + 18,
            hlZ,
            0xffecc2,
            440 * env.nightLightStrength,
            210,
            56,
            13,
            3.2,
            'headlight'
          );
        }
      } else if (hlOn && !spec.isBoat && spd > 15 && distSq < 920 * 920) {
        const hlX = vx + Math.cos(vAngle) * 62;
        const hlZ = vy + Math.sin(vAngle) * 62;
        this.nightLights.pushDynamicLight(
          hlX,
          getGroundHeight(hlX, hlZ) + 15,
          hlZ,
          0xffdfa8,
          380 * env.nightLightStrength,
          185,
          64,
          17,
          1.75,
          'headlight'
        );
      }
    }

    for (const [id, rig] of this.vehicleRigs) {
      if (!activeVehIds.has(id)) {
        this.scene.remove(rig.group);
        if (rig.glassClonedForDamage) rig.glassMat.dispose();
        this.vehicleRigs.delete(id);
      }
    }
    this.vehicleSuspension.prune(activeVehIds);

    // 3. Sync Organic Articulated 3D NPCs with Distance LODs + Stealth Cones + Sniper Lasers
    const activeNpcIds = new Set<number>();
    let coneIdx = 0;
    let sniperIdx = 0;

    for (const npc of state.npcs) {
      activeNpcIds.add(npc.id);
      const nx = lerp(npc.prevX, npc.x, t);
      const ny = lerp(npc.prevY, npc.y, t);
      const nAngle = lerpAngle(npc.prevAngle, npc.angle, t);

      const variant: CharacterSpriteVariant =
        npc.spriteVariant ??
        (npc.role === 'boss'
          ? 'boss_rathnavel'
          : npc.role === 'police'
            ? 'police'
            : npc.role === 'ally'
              ? 'ally'
              : npc.role === 'enemy'
                ? 'enemy_guard'
                : 'civilian_a');

      let rig = this.npcRigs.get(npc.id);
      if (!rig || this.npcVariants.get(npc.id) !== variant) {
        if (rig) this.scene.remove(rig.group);
        const charVar = resolveCharacterVariation(npc.id, variant, npc.role === 'boss');
        const assetId = this.resolveNpcGlbAssetId(variant);
        rig = this.modelRegistry.resolveSync(
          assetId,
          () => this.models.createCharacter(variant, npc.role === 'boss', !this.isSoftwareGl, npc.id),
          {
            shirtHex: charVar.shirtInt,
            pantsHex: charVar.pantsInt,
            skinHex: charVar.skinInt,
            hairHex: charVar.hairInt,
            accentHex: charVar.accentInt,
            heightScale: charVar.heightScale,
          }
        );
        this.csmRig.setupObjectMaterials(rig.group);
        this.scene.add(rig.group);
        this.npcRigs.set(npc.id, rig);
        this.npcVariants.set(npc.id, variant);
      }

      const dxNpc = nx - lodRefX;
      const dzNpc = ny - lodRefZ;
      const npcDistSq = dxNpc * dxNpc + dzNpc * dzNpc;
      const isMissionKeyNpc = Boolean(npc.isVip || npc.isFollowTarget || npc.role === 'boss');
      const npcLod = isMissionKeyNpc
        ? 0
        : evaluateEntityLod(npcDistSq, 'character', lodScale, rig.currentLod);
      recordEntityLod(this.entityLodCounters, npcLod);
      applyProceduralLodToRig(rig, npcLod, shadowsAllowed);
      if (npcLod === 3) {
        continue;
      }

      if (rig.glbRoot && (rig.glbRoot as THREE.LOD).isLOD) {
        (rig.glbRoot as THREE.LOD).update(this.camera);
      }

      const nGround = getGroundHeight(nx, ny);
      rig.group.position.set(nx, nGround + 0.08, ny);
      rig.group.rotation.y = -nAngle;

      if (isMissionKeyNpc || shouldUpdateEntityAnimation(npcLod, this.renderFrameIndex, npc.id)) {
        const moveSpd = Math.hypot(npc.vx, npc.vy);
        const dtScaled = npcLod === 0 ? dt : npcLod === 1 ? dt * 2 : dt * 4;
        const layeredAnim = this.activeQuality.layeredCharAnimEnabled && npcLod <= 1;
        const useFootIk = this.activeQuality.footIkEnabled && npcLod === 0;
        let slopeForward = 0;
        let slopeRight = 0;
        if (useFootIk) {
          const cf = Math.cos(nAngle);
          const sf = Math.sin(nAngle);
          const hFwd = getGroundHeight(nx + cf * 5, ny + sf * 5);
          const hBack = getGroundHeight(nx - cf * 5, ny - sf * 5);
          const hRight = getGroundHeight(nx - sf * 3, ny + cf * 3);
          const hLeft = getGroundHeight(nx + sf * 3, ny - cf * 3);
          slopeForward = (hFwd - hBack) / 10;
          slopeRight = (hRight - hLeft) / 6;
        }
        // Subtle LOD0 NPC head look-at toward Kai when nearby and not panicking
        let npcLookYaw: number | undefined;
        if (layeredAnim && npcLod === 0 && npcDistSq < 185 * 185 && npc.pedState !== 'flee') {
          const toPlayerAngle = Math.atan2(py - ny, px - nx);
          let diff = toPlayerAngle - nAngle;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          if (Math.abs(diff) < 1.35) {
            npcLookYaw = -diff; // rig +Y yaw turns left for positive angle
          }
        }
        this.charAnim.applyToRig(rig, {
          speed: moveSpd,
          walkCycle: npc.walkCycle ?? state.worldTime * 8,
          worldTime: state.worldTime,
          entityId: npc.id,
          isDodging: false,
          meleeSwingTimer: 0,
          shootAnimTimer: npc.shootAnimTimer ?? 0,
          hitFlash: npc.hitFlash,
          isPanicking: npc.pedState === 'flee',
          isCallingPolice: npc.pedState === 'call_police',
          hasUmbrella: Boolean(npc.hasUmbrella),
          twoHandedWeapon: npc.weapon === 'shotgun' || npc.weapon === 'smg',
          weaponId: npc.weapon,
          socialActivity: npc.socialActivity,
          vx: npc.vx,
          vy: npc.vy,
          facingAngle: nAngle,
          lookAtYawOffset: npcLookYaw,
          slopeForward,
          slopeRight,
          footIkEnabled: useFootIk,
          layeredAnimEnabled: layeredAnim,
          reducedMotion: state.settings.screenShake === false || Boolean(state.settings.reducedFlashing),
          dt: dtScaled,
        });
      }

      if (npc.hitFlash > 0) {
        rig.shirtMat.emissive.setHex(0xffffff);
        rig.shirtMat.emissiveIntensity = 0.75;
      } else {
        rig.shirtMat.emissive.setHex(0x000000);
        rig.shirtMat.emissiveIntensity = 0;
      }

      this.models.updateCharacterWeaponVisual(rig, npc.weapon);
      this.syncCharacterCustomWeaponGlb(rig, npc.weapon, variant, npc.id);
      rig.umbrellaGroup.visible = Boolean(npc.hasUmbrella) && npcLod <= 1;
      if (npc.hasUmbrella && npcLod <= 1) {
        rig.umbrellaCanopyMat.color.setHex(parseHex(npc.umbrellaColor, 0x2c4257));
      }

      // Subtle tactical ground indicator only on combat/mission NPCs (keeps civilians grounded & realistic)
      if (npc.isVip) {
        rig.ringMesh.visible = true;
        rig.ringMat.color.setHex(0x00e5ff);
      } else if (npc.isFollowTarget) {
        rig.ringMesh.visible = true;
        rig.ringMat.color.setHex(0xff2e88);
      } else if (npc.role === 'boss') {
        rig.ringMesh.visible = true;
        rig.ringMat.color.setHex(0xffd166);
      } else if (npc.role === 'enemy') {
        rig.ringMesh.visible = true;
        rig.ringMat.color.setHex(0xff3b5c);
      } else if (npc.role === 'ally') {
        rig.ringMesh.visible = true;
        rig.ringMat.color.setHex(0x10b981);
      } else if (npc.role === 'civilian' && npc.pedState === 'call_police') {
        rig.ringMesh.visible = true;
        rig.ringMat.color.setHex(0xff3b5c);
      } else {
        rig.ringMesh.visible = false;
      }

      if (npc.isStealthGuard && coneIdx < this.stealthConePool.length) {
        const cone = this.stealthConePool[coneIdx++];
        const range = npc.visionRange ?? 215;
        const alert = npc.alertLevel ?? 0;
        cone.visible = true;
        cone.position.set(nx, nGround + 1.35, ny);
        cone.rotation.y = -nAngle;
        cone.scale.set(range, 1, range);
        (cone.material as THREE.MeshBasicMaterial).color.setHex(
          alert > 60 ? 0xff2e88 : alert > 10 ? 0xff9e3d : 0x00e5ff
        );
      }

      if (npc.archetype === 'sniper' && (npc.sniperCharge ?? 0) > 0.05 && sniperIdx < this.sniperBeamPool.length) {
        const beam = this.sniperBeamPool[sniperIdx++];
        beam.visible = true;
        beam.position.set(nx, nGround + 16.5, ny);
        beam.rotation.y = -nAngle;
      }
    }

    for (const [id, rig] of this.npcRigs) {
      if (!activeNpcIds.has(id)) {
        this.scene.remove(rig.group);
        this.npcRigs.delete(id);
        this.npcVariants.delete(id);
      }
    }
    this.charAnim.prune(activeNpcIds);
    for (let i = coneIdx; i < this.stealthConePool.length; i++) this.stealthConePool[i].visible = false;
    for (let i = sniperIdx; i < this.sniperBeamPool.length; i++) this.sniperBeamPool[i].visible = false;

    // 4. Sync Articulated 3D Player Character (Kai)
    const onTrain = Boolean(state.player.trainMode && state.player.trainMode !== 'none');
    if (state.mode !== 'TITLE_DEMO' && state.player.vehicleId === null && !onTrain) {
      const p = state.player;
      const pAngle = lerpAngle(p.prevAngle, p.angle, t);
      const outfit = (state.playerOutfit ?? 'kai') as CharacterSpriteVariant;
      if (outfit !== this.playerOutfitCached) {
        this.playerOutfitCached = outfit;
        const pal = this.models.resolveCharacterPalette(outfit);
        this.playerRig.baseShirtColor.setHex(pal.shirt);
        this.playerRig.shirtMat.color.setHex(pal.shirt);
        this.playerRig.pantsMat.color.setHex(pal.pants);
      }

      this.interiors.sync(state.activeInterior ?? null);
      this.playerRig.group.visible = true;
      const pGroundY = state.activeInterior ? 0.0 : getGroundHeight(px, py);
      this.playerRig.group.position.set(px, pGroundY + 0.08, py);
      this.playerRig.group.rotation.y = -pAngle;

      const pSpd = Math.hypot(p.vx, p.vy);
      const dodging = (p.dodgeTimer ?? 0) > 0;
      const pLayered = this.activeQuality.layeredCharAnimEnabled;
      const pFootIk = this.activeQuality.footIkEnabled && !state.activeInterior;

      let pSlopeFwd = 0;
      let pSlopeRight = 0;
      if (pFootIk) {
        const cf = Math.cos(pAngle);
        const sf = Math.sin(pAngle);
        const hFwd = getGroundHeight(px + cf * 5, py + sf * 5);
        const hBack = getGroundHeight(px - cf * 5, py - sf * 5);
        const hRight = getGroundHeight(px - sf * 3, py + cf * 3);
        const hLeft = getGroundHeight(px + sf * 3, py - cf * 3);
        pSlopeFwd = (hFwd - hBack) / 10;
        pSlopeRight = (hRight - hLeft) / 6;
      }

      // Look-at yaw: Kai naturally glances along the camera aim direction (e.g. when orbiting or aiming)
      const camYaw = this.getCameraYaw();
      let pLookDiff = camYaw - pAngle;
      while (pLookDiff > Math.PI) pLookDiff -= Math.PI * 2;
      while (pLookDiff < -Math.PI) pLookDiff += Math.PI * 2;
      const pLookYaw = -pLookDiff;
      const pLookPitch = -this.userPitchOffset * 0.45;

      this.charAnim.applyToRig(this.playerRig, {
        speed: pSpd,
        walkCycle: p.walkCycle,
        worldTime: state.worldTime,
        entityId: -1,
        isDodging: dodging,
        meleeSwingTimer: p.meleeSwingTimer,
        shootAnimTimer: p.shootAnimTimer ?? 0,
        hitFlash: p.hitFlash,
        isPanicking: false,
        isCallingPolice: false,
        hasUmbrella: false,
        twoHandedWeapon: p.weapon === 'shotgun' || p.weapon === 'smg',
        weaponId: p.weapon,
        isAiming: Boolean(p.isAiming),
        isHidden: Boolean(p.isHidden),
        vehicleInteractTimer: p.vehicleInteractTimer ?? 0,
        vx: p.vx,
        vy: p.vy,
        facingAngle: pAngle,
        lookAtYawOffset: pLookYaw,
        lookAtPitchOffset: pLookPitch,
        slopeForward: pSlopeFwd,
        slopeRight: pSlopeRight,
        footIkEnabled: pFootIk,
        layeredAnimEnabled: pLayered,
        reducedMotion: state.settings.screenShake === false || Boolean(state.settings.reducedFlashing),
        dt,
      });

      if (p.hitFlash > 0) {
        this.playerRig.shirtMat.emissive.setHex(0xffffff);
        this.playerRig.shirtMat.emissiveIntensity = 0.75;
      } else {
        this.playerRig.shirtMat.emissive.setHex(0x000000);
        this.playerRig.shirtMat.emissiveIntensity = 0;
      }
      this.models.updateCharacterWeaponVisual(this.playerRig, p.weapon);
      this.syncCharacterCustomWeaponGlb(this.playerRig, p.weapon, state.playerOutfit, 0);
      const hiddenActive = Boolean(p.isHidden);
      this.playerRig.ringMesh.visible = dodging || hiddenActive;
      this.playerRig.ringMat.color.setHex(dodging ? 0x00e5ff : 0x10b981);
      this.playerRig.ringMat.opacity = dodging ? 0.85 : 0.62;
    } else {
      this.interiors.sync(state.activeInterior ?? null);
      this.playerRig.group.visible = false;
    }

    // 4b. Build & Sync 3D Police Hiding Spots (cover props always present; emerald beacon rings appear when wanted)
    if (!this.hideoutsBuilt && state.hidingSpots && state.hidingSpots.length > 0) {
      this.buildHidingSpotsVisuals(state.hidingSpots);
    }
    const showHideRings = state.wantedLevel > 0 && !state.activeInterior;
    for (let i = 0; i < this.hideoutRings.length; i++) {
      const hr = this.hideoutRings[i];
      hr.mesh.visible = showHideRings;
      if (showHideRings) {
        const dxH = px - hr.spot.x;
        const dyH = py - hr.spot.y;
        const inside = dxH * dxH + dyH * dyH <= hr.spot.radius * hr.spot.radius;
        const pulse = 1 + Math.sin(state.worldTime * 3.8 + i) * 0.045;
        hr.mesh.scale.set(hr.spot.radius * pulse, 1, hr.spot.radius * pulse);
        hr.mat.color.setHex(inside && state.playerHidden ? 0x34d399 : 0x10b981);
        hr.mat.opacity = inside && state.playerHidden ? 0.72 : 0.36;
      }
    }

    // 5. Sync Collectibles, Ramps, Shops, Neon Signs, Waypoint & Lighthouse
    const collectedReelSet = new Set(state.save.collectedReels);
    const completedJumpSet = new Set(state.save.completedJumps);
    for (const rl of this.reelMeshes) {
      const collected = collectedReelSet.has(rl.id);
      rl.mesh.visible = !collected;
      if (!collected) {
        rl.mesh.rotation.y = state.worldTime * 2.2;
        rl.mesh.position.y = rl.baseY + Math.sin(state.worldTime * 3.6 + rl.mesh.position.x) * 2.8;
      }
    }
    for (const rm of this.rampMats) {
      const done = completedJumpSet.has(rm.id);
      rm.mat.color.setHex(done ? 0x268599 : 0xd97b29);
      rm.mat.emissive.setHex(done ? 0x0b4c5c : 0x7a3808);
    }
    for (const sr of this.shopRings) {
      const pulse = 1 + Math.sin(state.worldTime * 3.2 + sr.x * 0.02) * 0.08;
      sr.mesh.scale.set(pulse, 1, pulse);
    }
    for (const ns of this.neonSignMats) {
      const flicker = reducedFlashing ? 1.0 : 0.92 + Math.sin(state.worldTime * 7.5 + ns.seed) * 0.08;
      ns.mat.emissiveIntensity = (0.30 + env.nightLightStrength * 0.85) * flicker;
    }
    if (this.lighthouseRig) {
      this.lighthouseRig.beamPivot.rotation.y = -state.worldTime * 0.62;
      this.lighthouseRig.beamMat.opacity = 0.18 * env.nightLightStrength;
      this.lighthouseRig.beamPivot.visible = env.nightLightStrength > 0.15;
    }
    this.trainsTupleScratch[0] = state.train;
    this.trainsTupleScratch[1] = state.secondaryTrain;
    this.customWorld?.updateFrame(
      this.trainsTupleScratch,
      state.worldTime,
      env.nightLightStrength,
      t,
      lodRefX,
      lodRefZ,
      this.camera,
      this.nightLights,
      reducedFlashing
    );

    if (this.chennaiMacroMode) {
      this.playerRig.group.visible = false;
      this.waypointGroup.visible = false;
      this.hideoutGroup.visible = false;
      if (this.landmarkDomeGroup) this.landmarkDomeGroup.visible = false;
      for (const rig of this.vehicleRigs.values()) rig.group.visible = false;
      for (const rig of this.npcRigs.values()) rig.group.visible = false;
    } else if (state.waypoint) {
      const isCustom = !state.hasActiveMission && state.hasCustomWaypoint;
      const col = isCustom ? 0xffd166 : 0x00e5ff;
      this.waypointGroup.visible = true;
      this.waypointGroup.position.set(
        state.waypoint.x,
        getGroundHeight(state.waypoint.x, state.waypoint.y),
        state.waypoint.y
      );
      this.waypointBeamMat.color.setHex(col);
      this.waypointRingMat.color.setHex(col);
      const pulse = 0.88 + Math.sin(state.worldTime * 4.2) * 0.2;
      this.waypointRingMesh.scale.set(pulse, 1, pulse);
    } else {
      this.waypointGroup.visible = false;
    }

    // 6. Sync Bullets, Fire Zones, Thrown Projectiles, Particles/Smoke, Skid Marks, Ripples & Muzzle Flashes
    let bIdx = 0;
    for (const b of state.bullets) {
      if (bIdx >= this.bulletPool.length) break;
      const mesh = this.bulletPool[bIdx++];
      const bx = lerp(b.prevX, b.x, t);
      const by = lerp(b.prevY, b.y, t);
      mesh.visible = true;
      mesh.position.set(bx, getGroundHeight(bx, by) + 15.8, by);
      mesh.rotation.y = -Math.atan2(b.vy, b.vx);
      const bm = mesh.material as THREE.MeshStandardMaterial;
      const bHex = parseHex(b.color, 0xffd166);
      bm.color.setHex(bHex);
      bm.emissive.setHex(bHex);
    }
    for (let i = bIdx; i < this.bulletPool.length; i++) this.bulletPool[i].visible = false;

    let fIdx = 0;
    if (state.fireZones) {
      for (const fz of state.fireZones) {
        if (fIdx >= this.firePool.length) break;
        const mesh = this.firePool[fIdx++];
        const ratio = Math.max(0, Math.min(1, fz.life / fz.maxLife));
        const flick = 0.9 + Math.sin(state.worldTime * 19 + fz.x) * 0.14;
        const fzGround = getGroundHeight(fz.x, fz.y);
        mesh.visible = true;
        mesh.position.set(fz.x, fzGround + 1, fz.y);
        mesh.scale.set(fz.radius * flick, 0.85 + ratio * 0.85, fz.radius * flick);
        (mesh.material as THREE.MeshBasicMaterial).opacity = 0.52 * ratio;
        this.nightLights.pushDynamicLight(
          fz.x,
          fzGround + 22,
          fz.y,
          0xff6b2b,
          950 * ratio,
          245,
          fz.radius * 2.2,
          36 * ratio,
          3.8,
          'fire'
        );
        this.decals.stampScorch(fz.x, fz.y, Math.max(16, fz.radius * 0.92), state.worldTime);
      }
    }
    for (let i = fIdx; i < this.firePool.length; i++) this.firePool[i].visible = false;

    let thIdx = 0;
    if (state.thrownProjectiles) {
      for (const pr of state.thrownProjectiles) {
        if (thIdx >= this.thrownPool.length) break;
        const mesh = this.thrownPool[thIdx++];
        mesh.visible = true;
        mesh.position.set(pr.x, getGroundHeight(pr.x, pr.y) + 10 + pr.z * 0.85, pr.y);
        const tm = mesh.material as THREE.MeshStandardMaterial;
        const thCol = pr.kind === 'molotov' ? 0xff8c2e : 0x268c5c;
        tm.color.setHex(thCol);
        tm.emissive.setHex(pr.kind === 'molotov' ? 0xff5a1a : 0x104028);
      }
    }
    for (let i = thIdx; i < this.thrownPool.length; i++) this.thrownPool[i].visible = false;

    // Split soft tire/exhaust smoke sprites from glowing sparks/debris
    let pIdx = 0;
    let smIdx = 0;
    for (const part of state.particles) {
      const ratio = Math.max(0, part.life / part.maxLife);
      const partGround = getGroundHeight(part.x, part.y);
      if (part.kind === 'smoke' && smIdx < this.smokePool.length) {
        const sp = this.smokePool[smIdx++];
        sp.visible = true;
        sp.position.set(part.x, partGround + 6 + (1 - ratio) * 28, part.y);
        const sScale = 14 + (1 - ratio) * 28;
        sp.scale.set(sScale, sScale, 1);
        const smMat = sp.material as THREE.SpriteMaterial;
        smMat.color.setHex(parseHex(part.color, 0xc2cbd4));
        smMat.opacity = ratio * 0.44;
      } else if (pIdx < this.particlePool.length) {
        const mesh = this.particlePool[pIdx++];
        mesh.visible = true;
        mesh.position.set(part.x, partGround + 12 + (1 - ratio) * 11, part.y);
        mesh.scale.setScalar(Math.max(0.32, (part.size / 3.4) * ratio));
        const pm = mesh.material as THREE.MeshBasicMaterial;
        pm.color.setHex(parseHex(part.color, 0xffb35c));
        pm.opacity = ratio;
        if (part.size >= 4.5 && ratio > 0.72) {
          this.decals.stampScorch(part.x, part.y, Math.max(12, part.size * 3.0), state.worldTime);
        } else if (part.size >= 2.2 && ratio > 0.85) {
          this.decals.stampImpact(part.x, part.y, state.worldTime);
        }
      }
    }
    for (let i = pIdx; i < this.particlePool.length; i++) this.particlePool[i].visible = false;
    for (let i = smIdx; i < this.smokePool.length; i++) this.smokePool[i].visible = false;

    // 3D Tire Skid Marks on Asphalt
    let skIdx = 0;
    const skStart = Math.max(0, state.skids.length - MAX_SKIDS);
    for (let i = skStart; i < state.skids.length && skIdx < this.skidPool.length; i++) {
      const s = state.skids[i];
      const dx = s.x2 - s.x1;
      const dz = s.y2 - s.y1;
      const dist = Math.hypot(dx, dz);
      if (dist < 1) continue;
      const mesh = this.skidPool[skIdx++];
      const mx = (s.x1 + s.x2) * 0.5;
      const mz = (s.y1 + s.y2) * 0.5;
      mesh.visible = true;
      mesh.position.set(mx, getGroundHeight(mx, mz) + 1.05, mz);
      mesh.rotation.y = -Math.atan2(dz, dx);
      mesh.scale.set(dist + 2, 1, 1);
      (mesh.material as THREE.MeshBasicMaterial).opacity = Math.min(0.6, s.alpha);
    }
    for (let i = skIdx; i < this.skidPool.length; i++) this.skidPool[i].visible = false;

    // 3D Rain Puddle Splash Ripples
    let ripIdx = 0;
    for (const rip of state.puddleRipples) {
      if (ripIdx >= this.ripplePool.length) break;
      const ratio = Math.max(0, Math.min(1, rip.life / rip.maxLife));
      const mesh = this.ripplePool[ripIdx++];
      mesh.visible = true;
      mesh.position.set(rip.x, getGroundHeight(rip.x, rip.y) + 1.1, rip.y);
      const rScale = 0.4 + (1 - ratio) * 1.45;
      mesh.scale.set(rScale, 1, rScale);
      (mesh.material as THREE.MeshBasicMaterial).opacity = ratio * 0.48;
    }
    for (let i = ripIdx; i < this.ripplePool.length; i++) this.ripplePool[i].visible = false;

    let spIdx = 0;
    for (const strip of state.spikeStrips) {
      if (spIdx >= this.spikePool.length) break;
      const g = this.spikePool[spIdx++];
      g.visible = true;
      g.position.set(strip.x, getGroundHeight(strip.x, strip.y) + 0.9, strip.y);
      g.rotation.y = -strip.angle;
      g.children[0].scale.set(strip.length, 1, strip.width);
      g.children[1].position.set(-strip.length / 2, 2.5, 0);
      g.children[2].position.set(strip.length / 2, 2.5, 0);
    }
    for (let i = spIdx; i < this.spikePool.length; i++) this.spikePool[i].visible = false;

    let dbIdx = 0;
    for (const body of state.downedBodies) {
      if (dbIdx >= this.bodyPool.length) break;
      const mesh = this.bodyPool[dbIdx++];
      mesh.visible = true;
      mesh.position.set(body.x, getGroundHeight(body.x, body.y) + 2.8, body.y);
      (mesh.material as THREE.MeshStandardMaterial).opacity = Math.min(1, body.life / 1.5);
    }
    for (let i = dbIdx; i < this.bodyPool.length; i++) this.bodyPool[i].visible = false;

    // Muzzle flash dynamic lights (highest priority in real PointLight pool)
    for (const mf of state.muzzleFlashes) {
      const ratio = Math.max(0, mf.life / mf.maxLife);
      this.nightLights.pushDynamicLight(
        mf.x,
        getGroundHeight(mf.x, mf.y) + 18,
        mf.y,
        parseHex(mf.color, 0xffd166),
        1350 * ratio,
        245,
        0,
        24 * ratio,
        4.6,
        'muzzle'
      );
    }

    // 7. Update GTA Vice City Third-Person Camera
    this.updateViceCamera(
      state,
      t,
      dt,
      px,
      py,
      playerVehAngle,
      playerVehSpeedRatio,
      playerVehElev,
      playerVehVx,
      playerVehVy
    );

    // Update 3-cascade CSM bounds & hybrid 100+ night city light pool AFTER camera update (zero 1-frame lag)
    this.csmRig.update(
      this.camera,
      this.lastFocusX,
      this.lastFocusZ,
      this.lastSunDirX,
      this.lastSunDirY,
      this.lastSunDirZ,
      this.lastSunColorHex,
      this.lastSunIntensity
    );
    this.lastActiveLightCount = this.nightLights.commitFrame(
      this.dynamicLights,
      this.activeQuality.maxDynamicLights,
      this.camera,
      this.lastFocusX,
      this.lastFocusZ,
      env.nightLightStrength,
      effectiveWetness,
      state.worldTime,
      reducedFlashing
    );

    // Keep Rain Curtain & Madras Ambient World Life animated
    this.updateRain3D(state, dt);
    if (this.madrasCity) {
      updateMadrasCityAmbient(this.madrasCity, state.worldTime, env.nightLightStrength);
    }
    if (this.madrasStreetLife) {
      updateMadrasStreetLife(
        this.madrasStreetLife,
        state.worldTime,
        env.nightLightStrength,
        this.lastSolar?.daylight ?? 0.5
      );
    }
    if (this.lastSolar) {
      applyMonsoonSurfaceMaterials(this.materials, env.weather, this.lastSolar, dt);
    }

    // Stage 3: Update GPU wind-bent palm foliage & enhanced Bay of Bengal ocean shader (zero allocations)
    const windP = computeWindFoliageParams(
      env.weather,
      state.worldTime,
      this.activeQuality.windFoliageEnabled,
      this.stage3WindScratch
    );
    this.windFoliageUniforms.uWindTime.value = state.worldTime;
    this.windFoliageUniforms.uWindStrength.value = windP.strength;
    this.windFoliageUniforms.uWindDir.value.set(windP.dirX, windP.dirZ);
    this.windFoliageUniforms.uWindFlutterFreq.value = windP.flutterFreq;
    this.windFoliageUniforms.uWindFlutterAmp.value = windP.flutterAmp;

    const oceanP = computeOceanShaderParams(
      env.weather,
      this.lastSolar?.daylight ?? 0.5,
      this.lastSolar?.altitudeDeg ?? 18,
      this.stage3OceanScratch
    );
    this.materials.updateOceanAtmosphere(
      this.lastSunDirX,
      this.lastSunDirY,
      this.lastSunDirZ,
      this.lastSunColorHex,
      oceanP.waveAmpScale,
      oceanP.fresnelStrength,
      oceanP.glitterStrength,
      oceanP.foamStrength,
      oceanP.whitecapStrength,
      oceanP.shallowR,
      oceanP.shallowG,
      oceanP.shallowB,
      oceanP.deepR,
      oceanP.deepG,
      oceanP.deepB
    );

    // Stage 4: Update Window Interior Parallax, Wet Road Micro-Detail & Dynamic Combat Decals (zero GC)
    const parP = computeInteriorParallaxParams(
      this.lastSolar?.daylight ?? 0.5,
      env.nightLightStrength,
      effectiveWetness,
      this.activeQuality.interiorParallaxEnabled,
      this.stage4ParallaxScratch
    );
    const microP = computeMicroSurfaceParams(
      env.weather,
      effectiveWetness,
      this.activeQuality.surfaceMicroDetailEnabled,
      this.stage4MicroScratch
    );
    this.materials.updateStage4Surfaces(
      parP.strength,
      parP.roomDepth,
      parP.roomGlow,
      parP.glassReflect,
      parP.baseGrimeStrength,
      microP.rainRippleStrength,
      microP.puddleContrast,
      state.worldTime
    );
    this.decals.syncDynamicDecals(state.worldTime);

    // 8. Submit Modern AAA WebGL 3D Render (Stage 2 GTAO/SSR + Stage 3 VolFog/GodRays + Bloom + FXAA + Stage 5 Filmic Camera & LUT + Grade)
    const composerWanted =
      this.activeQuality.bloomEnabled ||
      this.activeQuality.ssaoEnabled ||
      this.activeQuality.ssrEnabled ||
      this.activeQuality.volumetricFogEnabled ||
      this.activeQuality.godRaysEnabled ||
      this.activeQuality.taaEnabled ||
      this.activeQuality.motionBlurEnabled ||
      this.activeQuality.dofEnabled ||
      this.activeQuality.colorLutEnabled;
    if (this.composer && composerWanted) {
      try {
        if (this.stage2Pass) {
          computeStage2AoParams(
            this.activeQuality.id,
            this.activeQuality.ssaoResolutionScale,
            this.activeQuality.ssaoSteps,
            this.activeQuality.ssaoEnabled,
            this.stage2AoScratch
          );
          computeWetSsrParams(
            effectiveWetness,
            env.nightLightStrength,
            env.weather,
            this.activeQuality.ssrEnabled,
            this.activeQuality.ssrSteps,
            this.activeQuality.ssrResolutionScale,
            this.stage2SsrScratch
          );
          this.stage2Pass.syncParams(
            this.stage2AoScratch,
            this.stage2SsrScratch,
            state.worldTime
          );
        }
        if (this.stage3Pass) {
          this.camera.updateMatrixWorld();
          this.camera.matrixWorldInverse.copy(this.camera.matrixWorld).invert();
          _viewProjMat.multiplyMatrices(
            this.camera.projectionMatrix,
            this.camera.matrixWorldInverse
          );
          computeVolumetricAtmosphereParams(
            env.weather,
            this.lastSolar?.altitudeDeg ?? 18,
            this.lastSolar?.daylight ?? 0.5,
            env.nightLightStrength,
            this.activeQuality.volumetricFogEnabled,
            this.activeQuality.godRaysEnabled,
            this.activeQuality.godRaySteps,
            this.activeQuality.volumetricResolutionScale,
            reducedFlashing,
            this.stage3VolScratch
          );
          projectLightToScreenUv(
            this.camera.position.x,
            this.camera.position.y,
            this.camera.position.z,
            this.lastSunDirX,
            this.lastSunDirY,
            this.lastSunDirZ,
            _viewProjMat.elements,
            this.stage3LightScreenScratch
          );
          this.stage3Pass.syncParams(
            this.stage3VolScratch,
            this.stage3LightScreenScratch,
            this.lastSunDirX,
            this.lastSunDirY,
            this.lastSunDirZ,
            this.fog.color.getHex(),
            state.worldTime
          );
        }
        if (this.stage5Pass) {
          const focusDist = this.camera.position.distanceTo(this.currentTarget);
          computeStage5FilmicParams(
            state.mode,
            playerVehSpeedRatio,
            focusDist,
            this.lastSolar?.altitudeDeg ?? 18,
            this.lastSolar?.daylight ?? 0.5,
            env.nightLightStrength,
            reducedFlashing,
            state.settings.screenShake === false,
            this.activeQuality.taaEnabled,
            this.activeQuality.motionBlurEnabled,
            this.activeQuality.motionBlurSamples,
            this.activeQuality.dofEnabled,
            this.activeQuality.dofSamples,
            this.activeQuality.colorLutEnabled,
            this.stage5FilmicScratch
          );
          this.stage5Pass.syncParams(this.stage5FilmicScratch);
        }
        if (this.bloomPass) {
          this.bloomPass.enabled = this.activeQuality.bloomEnabled;
        }
        this.postFx?.update(state.worldTime, playerVehSpeedRatio, reducedFlashing);
        this.composer.render();

        // Adaptive frame-time guard in Auto mode: prevent sustained frame-rate collapse on slower GPUs
        if (
          this.appliedQualityId === 'auto' &&
          !this.autoLagThrottled &&
          this.renderFrameIndex > 120
        ) {
          if (this.smoothFrameMs > 38) {
            this.autoLagFrameStreak++;
            if (this.autoLagFrameStreak > 45) {
              this.autoLagThrottled = true;
              const downPr = Math.min(this.baseDpr, 1.0);
              this.renderer.setPixelRatio(downPr);
              this.activeQuality = {
                ...this.activeQuality,
                pixelRatioCap: Math.min(this.activeQuality.pixelRatioCap, 1.0),
                softShadowsEnabled: false,
                ssaoEnabled: false,
                ssrEnabled: false,
                volumetricFogEnabled: false,
                godRaysEnabled: false,
                taaEnabled: false,
                dofEnabled: false,
                motionBlurEnabled: false,
              };
              const effW = Math.max(64, Math.floor(this.viewW * downPr));
              const effH = Math.max(64, Math.floor(this.viewH * downPr));
              if (this.sceneDepthTex?.image) {
                this.sceneDepthTex.image.width = effW;
                this.sceneDepthTex.image.height = effH;
              }
              this.sceneRenderTarget?.setSize(effW, effH);
              this.composer.setPixelRatio(downPr);
              this.composer.setSize(this.viewW, this.viewH);
            }
          } else {
            this.autoLagFrameStreak = Math.max(0, this.autoLagFrameStreak - 1);
          }
        }
        return;
      } catch (err) {
        console.error('[ThreeRenderer] EffectComposer render failed, switching to direct 3D render:', err);
        this.composer = null;
        this.bloomPass = null;
        this.postFx = null;
        this.stage2Pass = null;
        this.stage3Pass = null;
        this.stage5Pass = null;
      }
    }
    this.renderer.render(this.scene, this.camera);
    this.lastSceneDrawCalls = this.renderer.info.render.calls;
    this.lastSceneTriangles = this.renderer.info.render.triangles;
  }

  private updateAtmosphereAndLights(state: RenderWorldState, alpha: number, dt: number): void {
    const env = state.environment;
    const reducedFlashing = Boolean(state.settings.reducedFlashing);

    // Monsoon storm lightning sky illumination (strictly disabled when reducedFlashing is enabled)
    const lightning = evaluateMonsoonLightning(
      env.weather,
      state.worldTime,
      reducedFlashing
    );

    const skyState = this.skyAtmosphere.update(
      env.clockHours,
      env.weather,
      state.worldTime,
      this.camera.position,
      this.renderer,
      this.scene,
      this.activeQuality.dynamicSkyIbl && !this.isSoftwareGl,
      env.cloudCover,
      lightning
    );
    this.lastSolar = skyState.solar;
    this.lastWeatherLabel = env.weatherLabel;
    this.lastCloudCover = env.cloudCover ?? (env.weather === 'heavy_monsoon' ? 0.96 : env.weather === 'drizzle' ? 0.64 : 0.24);
    this.lastWetness = env.wetness;
    this.lastWindKmh = env.windSpeedKmh ?? 12;

    // Horizon fog matched to physical atmospheric scattering sky & smooth coastal humidity
    // Keep daytime visibility crisp and vibrant; thicken slightly only during heavy monsoon squalls
    this.fog.color.setHex(skyState.fogColorHex);
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.setHex(skyState.fogColorHex);
    } else {
      this.scene.background = new THREE.Color(skyState.fogColorHex);
    }
    const humidity = env.fogHumidity ?? (env.weather === 'heavy_monsoon' ? 0.94 : env.weather === 'drizzle' ? 0.62 : 0.28);
    const dayClarity = skyState.solar.daylight;
    const baseFogDensity =
      (0.00016 + (1 - dayClarity) * 0.00016) +
      humidity * (env.weather === 'heavy_monsoon' ? 0.00034 : 0.00020);
    // Gentle atmospheric aerial perspective across Greater Chennai skyline (never zero fog!)
    this.fog.density = this.chennaiMacroMode ? baseFogDensity * 0.48 : baseFogDensity;

    // Analytical Eye Adaptation (zero synchronous readRenderTargetPixels GPU stall)
    this.lastSkyTargetExposure = skyState.exposure;
    this.eyeAdaptation.ingestAnalytical(
      skyState.solar.daylight,
      env.wetness,
      this.lastActiveLightCount,
      skyState.exposure
    );
    this.renderer.toneMappingExposure = this.eyeAdaptation.step(dt);

    const focusX =
      state.mode === 'TITLE_DEMO' || state.mode === 'CUTSCENE'
        ? lerp(state.cam.prevX, state.cam.x, alpha)
        : lerp(state.player.prevX, state.player.x, alpha);
    const focusZ =
      state.mode === 'TITLE_DEMO' || state.mode === 'CUTSCENE'
        ? lerp(state.cam.prevY, state.cam.y, alpha)
        : lerp(state.player.prevY, state.player.y, alpha);
    this.lastFocusX = this.chennaiMacroMode && !state.benchmarkPose ? this.chennaiMacroTargetX : focusX;
    this.lastFocusZ = this.chennaiMacroMode && !state.benchmarkPose ? this.chennaiMacroTargetZ : focusZ;

    // Stage 4: Rolling cumulus/monsoon cloud-shadow sun modulation (Med/High/Ultra only)
    const cloudShadow =
      this.activeQuality.cloudShadowsEnabled && skyState.solar.daylight > 0.14
        ? computeDynamicCloudShadow(focusX, focusZ, state.worldTime, this.lastCloudCover)
        : 1.0;

    // Calibrated IBL scale: keeps daytime PBR reflections rich without overpowering direct sunlight
    const timeEnvBase = 0.28 + (1 - skyState.solar.daylight) * 0.36;

    // Stage 1 Regional Irradiance Probes + Hemisphere Bounce & Shadow-Fill Ambient
    this.hemiLight.color.setHex(lightning > 0.25 ? 0xdbeeff : skyState.hemiSkyHex);
    if (this.activeQuality.irradianceProbesEnabled) {
      evaluateIrradianceAt(
        focusX,
        focusZ,
        skyState.solar.daylight,
        env.nightLightStrength,
        env.wetness,
        MADRAS_IRRADIANCE_ZONES,
        this.irradianceScratch
      );
      const targetHemiInt = (skyState.hemiIntensity + lightning * 1.15) * this.irradianceScratch.skyOcclusion;
      this.hemiLight.intensity = THREE.MathUtils.damp(this.hemiLight.intensity, targetHemiInt, 4.5, dt);
      _color.setRGB(
        this.irradianceScratch.groundTint.r,
        this.irradianceScratch.groundTint.g,
        this.irradianceScratch.groundTint.b
      );
      this.hemiLight.groundColor.setHex(skyState.hemiGroundHex).lerp(_color, 0.55);

      this.ambientFillLight.color.setRGB(
        this.irradianceScratch.ambientColor.r,
        this.irradianceScratch.ambientColor.g,
        this.irradianceScratch.ambientColor.b
      );
      const dayAmbScale = 0.55 + (1 - skyState.solar.daylight) * 0.45;
      this.ambientFillLight.intensity = THREE.MathUtils.damp(
        this.ambientFillLight.intensity,
        this.irradianceScratch.ambientIntensity * dayAmbScale,
        4.5,
        dt
      );
      this.scene.environmentIntensity = THREE.MathUtils.damp(
        this.scene.environmentIntensity,
        this.irradianceScratch.envIntensityScale * timeEnvBase,
        4.0,
        dt
      );
      this.lastProbeZoneName = this.irradianceScratch.activeZoneName;
    } else {
      this.hemiLight.intensity = skyState.hemiIntensity + lightning * 1.15;
      this.hemiLight.groundColor.setHex(skyState.hemiGroundHex);
      this.ambientFillLight.intensity = 0;
      this.scene.environmentIntensity = timeEnvBase;
      this.lastProbeZoneName = 'OFF';
    }

    // Cache astronomical Sun / Moon directional vector & color for post-camera CSM update
    const lunar = computeLunarPosition(skyState.solar);
    const useMoon = skyState.solar.daylight < 0.14;
    const kx = useMoon ? lunar.dirX : skyState.solar.dirX;
    const ky = Math.max(0.24, useMoon ? lunar.dirY : skyState.solar.dirY);
    const kz = useMoon ? lunar.dirZ : skyState.solar.dirZ;

    this.lastSunDirX = kx;
    this.lastSunDirY = ky;
    this.lastSunDirZ = kz;
    this.lastSunColorHex = lightning > 0.25 ? 0xeef6ff : skyState.sunLightHex;
    this.lastSunIntensity = skyState.sunIntensity * cloudShadow + lightning * 2.2;

    // Cool coastal ocean rim backlight opposite the sun/moon (gives crisp night-time character/car rim highlights!)
    this.rimLight.position.set(focusX - kx * 340, 175, focusZ - kz * 340);
    this.rimLight.target.position.set(focusX, 0, focusZ);
    this.rimLight.target.updateMatrixWorld();
    this.rimLight.color.setHex(useMoon ? 0x7cb8e8 : 0x89b4d9);
    this.rimLight.intensity = 0.26 + (1 - skyState.solar.daylight) * 0.46;

    // Stage 4: 3D Lightning Bolts, Terrain-Conformed Rain Splash Rings & Coastal Sea-Spray Mist
    this.atmosphereFx.update({
      focusX,
      focusZ,
      cameraX: this.camera.position.x,
      cameraZ: this.camera.position.z,
      worldTime: state.worldTime,
      rainDensity: env.rainDensity,
      windSpeedKmh: this.lastWindKmh,
      windAngleRad: env.windAngleRad ?? 2.52,
      lightningIntensity: lightning,
      stormCellAzimuthRad: env.stormCellAzimuthRad ?? 0.85,
      fogColorHex: skyState.fogColorHex,
      daylight: skyState.solar.daylight,
      reducedFlashing,
    });
  }

  private updateViceCamera(
    state: RenderWorldState,
    alpha: number,
    dt: number,
    px: number,
    py: number,
    playerVehAngle: number,
    playerVehSpeedRatio: number,
    playerVehElev: number,
    playerVehVx: number,
    playerVehVy: number
  ): void {
    const reducedMotion = state.settings.screenShake === false;

    if (state.benchmarkPose) {
      const bp = state.benchmarkPose;
      const foX = this.chennaiMacroMode && this.chennaiMacro ? this.chennaiMacro.floatingOrigin.offsetX : 0;
      const foZ = this.chennaiMacroMode && this.chennaiMacro ? this.chennaiMacro.floatingOrigin.offsetZ : 0;
      const eyeX = bp.eyeX - foX;
      const eyeZ = bp.eyeZ - foZ;
      const tgtX = bp.targetX - foX;
      const tgtZ = bp.targetZ - foZ;
      updateSharedCameraDitherUniforms(false, 0, 0, 0, 0, 0, 0);
      this.camera.up.set(0, 1, 0);
      this.camera.position.set(eyeX, bp.eyeY, eyeZ);
      this.currentEye.set(eyeX, bp.eyeY, eyeZ);
      this.currentTarget.set(tgtX, bp.targetY, tgtZ);
      resetCameraSpring3D(this.eyeSpring, eyeX, bp.eyeY, eyeZ);
      resetCameraSpring3D(this.targetSpring, tgtX, bp.targetY, tgtZ);
      if (Math.abs(this.camera.fov - bp.fov) > 0.01) {
        this.camera.fov = bp.fov;
        this.camera.updateProjectionMatrix();
      }
      this.camera.lookAt(this.currentTarget);
      this.cameraInitialized = true;
      this.prevMode = state.mode;
      return;
    }

    if (this.chennaiMacroMode && !state.benchmarkPose) {
      const foX = this.chennaiMacro ? this.chennaiMacro.floatingOrigin.offsetX : 0;
      const foZ = this.chennaiMacro ? this.chennaiMacro.floatingOrigin.offsetZ : 0;
      const playable = this.chennaiPlayable;

      if (playable && !playable.overview && state.mode === 'PLAYING') {
        // Smooth third-person GTA-style chase camera directly behind Kai or driven car
        const inCar = playable.activeVehicleId !== null;
        const speedNorm = Math.min(1, Math.abs(playable.speed) / 95);
        const chaseDist = inCar
          ? Math.max(18, Math.min(48, this.chennaiMacroDistance + speedNorm * 10))
          : Math.max(13, Math.min(20, this.chennaiMacroDistance * 0.42));
        const chaseH = inCar ? 8.8 + speedNorm * 2.2 : 6.4;
        const lookYaw = playable.yaw + this.userOrbitOffset;
        const shoulderRight = inCar ? 0 : 1.15;
        const desiredEyeX =
          playable.x - foX - Math.sin(lookYaw) * chaseDist - Math.cos(lookYaw) * shoulderRight;
        const desiredEyeZ =
          playable.z - foZ - Math.cos(lookYaw) * chaseDist + Math.sin(lookYaw) * shoulderRight;
        const desiredEyeY = playable.y + chaseH + Math.max(-2, this.userPitchOffset * 10);
        const desiredTgtX = playable.x - foX + Math.sin(playable.yaw) * (inCar ? 9 : 4.2);
        const desiredTgtZ = playable.z - foZ + Math.cos(playable.yaw) * (inCar ? 9 : 4.2);
        const desiredTgtY = playable.y + (inCar ? 3.2 : 3.4);

        updateSharedCameraDitherUniforms(false, 0, 0, 0, 0, 0, 0);
        this.camera.up.set(0, 1, 0);
        _v1.set(desiredEyeX, desiredEyeY, desiredEyeZ);
        _v2.set(desiredTgtX, desiredTgtY, desiredTgtZ);
        const smoothK = this.cameraInitialized ? 1 - Math.exp(-8.5 * dt) : 1;
        this.camera.position.lerp(_v1, smoothK);
        this.currentTarget.lerp(_v2, smoothK);
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, inCar ? 58 + speedNorm * 10 : 54, 6, dt);
        this.camera.updateProjectionMatrix();
        this.camera.lookAt(this.currentTarget);
        this.cameraInitialized = true;
        this.prevMode = state.mode;
        return;
      }

      // Scenic City Overview / Title Flyover over Real Greater Chennai
      const centerX = playable && !playable.overview ? playable.x : this.chennaiMacroTargetX;
      const centerZ = playable && !playable.overview ? playable.z : this.chennaiMacroTargetZ;
      const angle = state.worldTime * 0.03 + this.userOrbitOffset;
      const radius = state.mode === 'TITLE_DEMO' ? 680 : Math.max(240, this.chennaiMacroDistance);
      const pitchRatio = Math.max(0.18, Math.min(1.15, 0.44 + this.userPitchOffset * 0.45));
      const eyeX = centerX - foX + Math.cos(angle) * radius;
      const eyeY = Math.max(72, radius * pitchRatio);
      const eyeZ = centerZ - foZ + Math.sin(angle) * radius;
      const tgtX = centerX - foX;
      const tgtZ = centerZ - foZ;
      updateSharedCameraDitherUniforms(false, 0, 0, 0, 0, 0, 0);
      this.camera.up.set(0, 1, 0);
      this.camera.position.set(eyeX, eyeY, eyeZ);
      this.currentEye.set(eyeX, eyeY, eyeZ);
      this.currentTarget.set(tgtX, 24, tgtZ);
      this.camera.fov = 56;
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(this.currentTarget);
      this.cameraInitialized = true;
      this.prevMode = state.mode;
      return;
    }

    if (state.mode === 'TITLE_DEMO') {
      const fly = evaluateTitleFlyoverPose(state.worldTime);
      updateSharedCameraDitherUniforms(false, 0, 0, 0, 0, 0, 0);
      this.camera.up.set(0, 1, 0);
      _v1.set(fly.eyeX, fly.eyeY, fly.eyeZ);
      _v2.set(fly.targetX, fly.targetY, fly.targetZ);
      this.camera.position.lerp(_v1, this.cameraInitialized ? 1 - Math.exp(-3.2 * dt) : 1);
      this.currentTarget.lerp(_v2, this.cameraInitialized ? 1 - Math.exp(-4.2 * dt) : 1);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, fly.fov, 4.5, dt);
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(this.currentTarget);
      this.cameraInitialized = true;
      this.prevMode = state.mode;
      return;
    }

    if (state.mode === 'CUTSCENE') {
      const cx = lerp(state.cam.prevX, state.cam.x, alpha);
      const cz = lerp(state.cam.prevY, state.cam.y, alpha);
      const cGround = getGroundHeight(cx, cz);
      const sweep = Math.sin(state.worldTime * 0.3) * 0.55;
      updateSharedCameraDitherUniforms(false, 0, 0, 0, 0, 0, 0);
      this.camera.up.set(0, 1, 0);
      _v1.set(cx + Math.cos(sweep + 1.1) * 155, cGround + 58, cz + Math.sin(sweep + 1.1) * 155);
      _v2.set(cx, cGround + 22, cz);
      this.camera.position.lerp(_v1, this.cameraInitialized ? 1 - Math.exp(-4.0 * dt) : 1);
      this.currentTarget.lerp(_v2, this.cameraInitialized ? 1 - Math.exp(-5.0 * dt) : 1);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 52, 5, dt);
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(this.currentTarget);
      this.cameraInitialized = true;
      this.prevMode = state.mode;
      return;
    }

    // Active PLAYING mode — Stage 2 Readable Third-Person Chase Camera
    const inTrain = Boolean(state.player.trainMode && state.player.trainMode !== 'none');
    const inVehicle = state.player.vehicleId !== null || inTrain;
    const boardedTrain = inTrain
      ? state.secondaryTrain && state.player.boardedTrainId === state.secondaryTrain.id
        ? state.secondaryTrain
        : state.train
      : null;
    const boardedCar = boardedTrain
      ? (boardedTrain.cars[boardedTrain.boardedCarIndex] ?? boardedTrain.cars[0])
      : null;
    const camVehAngle = boardedCar ? Math.PI * 0.5 - boardedCar.yaw : playerVehAngle;
    const camVehSpeedRatio = boardedTrain
      ? Math.min(1, Math.abs(boardedTrain.speedS) / 520)
      : playerVehSpeedRatio;
    const camVehElev = boardedCar ? boardedCar.y3 + 22 : playerVehElev;
    const preset: ViceCameraPreset = state.settings.cameraPreset ?? 'chase_close';
    const jumpedFar = Math.hypot(this.currentTarget.x - px, this.currentTarget.z - py) > 650;
    const snappedThisFrame =
      !this.cameraInitialized ||
      (this.prevMode !== null && this.prevMode !== 'PLAYING' && this.prevMode !== 'PAUSED') ||
      jumpedFar;
    this.prevMode = state.mode;

    if (snappedThisFrame) {
      this.cameraInitialized = false;
      this.userOrbitOffset = 0;
      this.userPitchOffset = 0;
      this.userOrbitHoldTimer = 0;
      this.smoothedCollisionT = 1;
      this.smoothedSideSlide = 0;
      this.smoothedLiftOffset = 0;
      this.smoothedNearExtraH = 0;
      this.smoothedNearShoulder = 0;
      this.smoothedAimBlend = 0;
      this.smoothedLookAheadX = 0;
      this.smoothedLookAheadZ = 0;
      this.smoothedRollLean = 0;
    }

    if (this.userOrbitHoldTimer > 0) {
      this.userOrbitHoldTimer = Math.max(0, this.userOrbitHoldTimer - dt);
    }

    const footSpeed = Math.hypot(state.player.vx, state.player.vy);
    const isAiming = !inVehicle && (state.player.shootAnimTimer ?? 0) > 0;
    const isSprinting = !inVehicle && footSpeed > 152 && !isAiming;
    const prevYaw = this.cameraYaw;

    if (inVehicle) {
      const speed = Math.hypot(playerVehVx, playerVehVy);
      const forwardDot =
        playerVehVx * Math.cos(camVehAngle) + playerVehVy * Math.sin(camVehAngle);
      let desiredCarYaw = camVehAngle;
      if (!inTrain && speed > 45 && forwardDot > 20) {
        const velAngle = Math.atan2(playerVehVy, playerVehVx);
        desiredCarYaw = lerpAngle(camVehAngle, velAngle, 0.35);
      }

      if (this.userOrbitHoldTimer <= 0 && speed > 18) {
        this.userOrbitOffset = dampAngle(this.userOrbitOffset, 0, 4.5, dt);
        this.userPitchOffset = THREE.MathUtils.damp(this.userPitchOffset, 0, 4.5, dt);
      }

      const targetYaw = normalizeAngle(desiredCarYaw + this.userOrbitOffset);
      this.cameraYaw = this.cameraInitialized
        ? dampAngle(this.cameraYaw, targetYaw, inTrain ? 5.6 : 7.2, dt)
        : targetYaw;
    } else {
      if (Math.abs(this.userOrbitOffset) > 1e-4) {
        this.cameraYaw = normalizeAngle(this.cameraYaw + this.userOrbitOffset);
        this.userOrbitOffset = 0;
      } else if (!this.cameraInitialized) {
        this.cameraYaw = lerpAngle(state.player.prevAngle, state.player.angle, alpha);
      }

      if (this.userOrbitHoldTimer <= 0) {
        if (Math.abs(this.userPitchOffset) > 1e-4) {
          this.userPitchOffset = THREE.MathUtils.damp(this.userPitchOffset, 0, 3.8, dt);
        }
        if (footSpeed > 18 && !isAiming) {
          const moveYaw = Math.atan2(state.player.vy, state.player.vx);
          const headingDiff = Math.abs(normalizeAngle(moveYaw - this.cameraYaw));
          if (headingDiff < 2.26) {
            this.cameraYaw = dampAngle(this.cameraYaw, moveYaw, 2.4, dt);
          }
        }
      }
    }

    const yawRate = dt > 1e-4 && this.cameraInitialized
      ? normalizeAngle(this.cameraYaw - prevYaw) / dt
      : 0;
    this.prevCameraYaw = this.cameraYaw;

    const activeInterior = state.activeInterior;
    const anchorElev = activeInterior ? 0 : inVehicle ? camVehElev : getGroundHeight(px, py);

    // Gather nearby vehicle & tall static prop occluders into zero-GC scratch pools
    _activeVehOccluders.length = 0;
    _activePropOccluders.length = 0;
    let nearbyBuildings: readonly BuildingRect[] = [];

    if (!activeInterior) {
      let vPoolIdx = 0;
      for (let i = 0; i < state.vehicles.length && vPoolIdx < _vehOccluderPool.length; i++) {
        const v = state.vehicles[i];
        if (inVehicle && v.id === state.player.vehicleId) continue;
        const vx = lerp(v.prevX, v.x, alpha);
        const vz = lerp(v.prevY, v.y, alpha);
        const dx = vx - px;
        const dz = vz - py;
        if (dx * dx + dz * dz > 240 * 240) continue;
        const spec = VEHICLE_SPECS[v.kind];
        const slot = _vehOccluderPool[vPoolIdx++];
        slot.id = v.id;
        slot.x = vx;
        slot.y = getGroundHeight(vx, vz) + 0.9;
        slot.z = vz;
        slot.halfLength = spec.length * 0.52;
        slot.halfWidth = spec.width * 0.54;
        slot.height =
          v.kind === 'armoured_van' || v.kind === 'gold_truck'
            ? 30
            : v.kind === 'auto_rickshaw'
              ? 24
              : v.kind === 'scooter'
                ? 15
                : 21;
        slot.yaw = lerpAngle(v.prevAngle, v.angle, alpha);
        _activeVehOccluders.push(slot);
      }

      if (this.madrasStreetLife) {
        const slProps = this.madrasStreetLife.tallPropOccluders;
        for (let i = 0; i < slProps.length; i++) {
          const pr = slProps[i];
          const dx = pr.x - px;
          const dz = pr.z - py;
          if (dx * dx + dz * dz <= 220 * 220) {
            _activePropOccluders.push(pr);
          }
        }
      }
      this.chunkStreamer.collectPropOccludersNear(px, py, 220, _activePropOccluders);

      nearbyBuildings = BUILDING_GRID.queryRect(px - 220, py - 220, 440, 440) as readonly BuildingRect[];
    }

    // Near-large-object auto-adjust on foot (opens sightline beside parked cars & tight walls)
    if (!inVehicle && !activeInterior) {
      computeNearLargeObjectAdjust(
        px,
        py,
        this.cameraYaw,
        nearbyBuildings,
        _activeVehOccluders,
        _activePropOccluders,
        _nearAdjust
      );
      this.smoothedNearExtraH = this.cameraInitialized
        ? THREE.MathUtils.damp(this.smoothedNearExtraH, _nearAdjust.extraHeight, 5.5, dt)
        : _nearAdjust.extraHeight;
      this.smoothedNearShoulder = this.cameraInitialized
        ? THREE.MathUtils.damp(this.smoothedNearShoulder, _nearAdjust.shoulderBias, 5.5, dt)
        : _nearAdjust.shoulderBias;
    } else {
      this.smoothedNearExtraH = THREE.MathUtils.damp(this.smoothedNearExtraH, 0, 6.5, dt);
      this.smoothedNearShoulder = THREE.MathUtils.damp(this.smoothedNearShoulder, 0, 6.5, dt);
    }

    // Smooth aim-zoom blend
    const targetAim = isAiming ? 1 : 0;
    this.smoothedAimBlend = this.cameraInitialized
      ? THREE.MathUtils.damp(this.smoothedAimBlend, targetAim, targetAim > this.smoothedAimBlend ? 14 : 6.5, dt)
      : targetAim;

    const shoulderSetting = state.settings.cameraShoulderOffset ?? 'right';
    const baseShoulderWu = SHOULDER_OFFSET_WU[shoulderSetting] ?? 9.5;
    const effectiveShoulderWu = inVehicle ? 0 : baseShoulderWu + this.smoothedNearShoulder;

    const pose = computeChaseCameraPose(
      {
        anchorX: px,
        anchorY: py,
        anchorElevation: anchorElev,
        yaw: this.cameraYaw,
        inVehicle,
        speedRatio: inVehicle ? camVehSpeedRatio : Math.min(1, footSpeed / 210),
        preset,
        pitchOffset: this.userPitchOffset,
        shoulderOffset: effectiveShoulderWu,
        extraHeight: this.smoothedNearExtraH,
        aimBlend: this.smoothedAimBlend,
      },
      _chasePose
    );

    if (inTrain && !activeInterior) {
      const trainBoomScale = 2.05;
      pose.eyeX = px + (pose.eyeX - px) * trainBoomScale;
      pose.eyeZ = py + (pose.eyeZ - py) * trainBoomScale;
      pose.eyeY = anchorElev + Math.max(46, (pose.eyeY - anchorElev) * 1.65);
    }

    // Movement look-ahead vector so the view anticipates player travel direction
    const moveVx = inVehicle ? playerVehVx : state.player.vx;
    const moveVy = inVehicle ? playerVehVy : state.player.vy;
    computeMovementLookAhead(moveVx, moveVy, inVehicle, inVehicle ? 360 : 210, _lookAhead);
    this.smoothedLookAheadX = this.cameraInitialized
      ? THREE.MathUtils.damp(this.smoothedLookAheadX, _lookAhead.x, 4.8, dt)
      : _lookAhead.x;
    this.smoothedLookAheadZ = this.cameraInitialized
      ? THREE.MathUtils.damp(this.smoothedLookAheadZ, _lookAhead.z, 4.8, dt)
      : _lookAhead.z;

    let dampedEyeX: number;
    let dampedEyeZ: number;
    let dampedEyeY: number;
    let minGroundY: number;

    if (activeInterior) {
      minGroundY = MIN_CAMERA_GROUND_CLEARANCE;
      const maxHalfW = activeInterior.roomWidth * 0.5 - 10;
      const maxHalfD = activeInterior.roomDepth * 0.5 - 10;
      const pull = 0.72;
      const rawX = px + (pose.eyeX - px) * pull;
      const rawZ = py + (pose.eyeZ - py) * pull;
      dampedEyeX = Math.max(
        activeInterior.originX - maxHalfW,
        Math.min(activeInterior.originX + maxHalfW, rawX)
      );
      dampedEyeZ = Math.max(
        activeInterior.originY - maxHalfD,
        Math.min(activeInterior.originY + maxHalfD, rawZ)
      );
      dampedEyeY = Math.max(minGroundY, Math.min(48, pose.eyeY * 0.82));
      this.smoothedCollisionT = 1;
      this.smoothedSideSlide = 0;
      this.smoothedLiftOffset = 0;
    } else {
      const eyeGroundY = getGroundHeight(pose.eyeX, pose.eyeZ);
      minGroundY = Math.max(
        MIN_CAMERA_GROUND_CLEARANCE,
        anchorElev + MIN_CAMERA_GROUND_CLEARANCE,
        eyeGroundY + MIN_CAMERA_GROUND_CLEARANCE
      );
      const resolvedObs = resolveCameraObstacles(
        {
          anchorX: px,
          anchorY: py,
          anchorElevation: anchorElev,
          eyeX: pose.eyeX,
          eyeY: pose.eyeY,
          eyeZ: pose.eyeZ,
          cameraYaw: this.cameraYaw,
          buildings: nearbyBuildings,
          vehicles: _activeVehOccluders,
          props: _activePropOccluders,
          minGroundY,
          inVehicle,
        },
        _obstacleResult
      );

      // Asymmetric pull-in / evasion damping: evade obstacles swiftly, release smoothly
      const collLambda = resolvedObs.pullbackT < this.smoothedCollisionT ? 24.0 : 6.2;
      const evadeLambda =
        Math.abs(resolvedObs.sideSlide) > Math.abs(this.smoothedSideSlide) ||
        resolvedObs.liftOffset > this.smoothedLiftOffset
          ? 14.0
          : 5.2;

      if (!this.cameraInitialized) {
        this.smoothedCollisionT = resolvedObs.pullbackT;
        this.smoothedSideSlide = resolvedObs.sideSlide;
        this.smoothedLiftOffset = resolvedObs.liftOffset;
      } else {
        this.smoothedCollisionT = THREE.MathUtils.damp(
          this.smoothedCollisionT,
          resolvedObs.pullbackT,
          collLambda,
          dt
        );
        this.smoothedSideSlide = THREE.MathUtils.damp(
          this.smoothedSideSlide,
          resolvedObs.sideSlide,
          evadeLambda,
          dt
        );
        this.smoothedLiftOffset = THREE.MathUtils.damp(
          this.smoothedLiftOffset,
          resolvedObs.liftOffset,
          evadeLambda,
          dt
        );
      }

      const rightX = -Math.sin(this.cameraYaw);
      const rightZ = Math.cos(this.cameraYaw);
      dampedEyeX = px + (pose.eyeX - px) * this.smoothedCollisionT + rightX * this.smoothedSideSlide;
      dampedEyeZ = py + (pose.eyeZ - py) * this.smoothedCollisionT + rightZ * this.smoothedSideSlide;
      const resolvedGroundY = getGroundHeight(dampedEyeX, dampedEyeZ);
      minGroundY = Math.max(minGroundY, resolvedGroundY + MIN_CAMERA_GROUND_CLEARANCE);
      dampedEyeY = Math.max(minGroundY, pose.eyeY + this.smoothedLiftOffset);
    }

    const speedRatio = inVehicle ? playerVehSpeedRatio : Math.min(1, footSpeed / 210);
    const jitter = computeOrganicCameraJitter(
      state.worldTime,
      inVehicle,
      speedRatio,
      reducedMotion,
      _camJitter
    );
    const impact = computeImpactShakeOffset(
      state.worldTime,
      state.cam.shake,
      reducedMotion,
      _impactShake
    );
    const targetFov = computeDynamicFov(
      pose.fov,
      inVehicle,
      speedRatio,
      isAiming,
      reducedMotion,
      isSprinting
    );
    const targetRoll =
      computeCameraRollLean(yawRate, speedRatio, inVehicle, isSprinting, reducedMotion) +
      impact.rollRad;
    this.smoothedRollLean = this.cameraInitialized
      ? THREE.MathUtils.damp(this.smoothedRollLean, targetRoll, 9.5, dt)
      : 0;

    // Critically-damped 3D spring follow on base eye & target (organic weight, zero overshoot)
    const desiredTargetX = pose.targetX + this.smoothedLookAheadX;
    const desiredTargetY = pose.targetY;
    const desiredTargetZ = pose.targetZ + this.smoothedLookAheadZ;

    if (
      Number.isFinite(dampedEyeX) &&
      Number.isFinite(dampedEyeY) &&
      Number.isFinite(dampedEyeZ) &&
      Number.isFinite(desiredTargetX) &&
      Number.isFinite(desiredTargetY) &&
      Number.isFinite(desiredTargetZ)
    ) {
      if (!this.cameraInitialized) {
        resetCameraSpring3D(this.eyeSpring, dampedEyeX, dampedEyeY, dampedEyeZ);
        resetCameraSpring3D(this.targetSpring, desiredTargetX, desiredTargetY, desiredTargetZ);
        this.camera.fov = targetFov;
        this.cameraInitialized = true;
      } else {
        const eyeOmega = inVehicle ? 11.5 : 13.5;
        const targetOmega = inVehicle ? 15.0 : 16.5;
        stepCameraSpring3D(this.eyeSpring, dampedEyeX, dampedEyeY, dampedEyeZ, eyeOmega, dt);
        stepCameraSpring3D(this.targetSpring, desiredTargetX, desiredTargetY, desiredTargetZ, targetOmega, dt);
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7.5, dt);
      }
    }

    const finalEyeY = activeInterior
      ? Math.max(minGroundY, Math.min(50, this.eyeSpring.y + impact.y * 0.4))
      : Math.max(minGroundY, this.eyeSpring.y + impact.y + jitter.y);
    this.currentEye.set(
      this.eyeSpring.x + impact.x + jitter.x,
      finalEyeY,
      this.eyeSpring.z
    );
    this.currentTarget.set(
      this.targetSpring.x + impact.x * 0.3,
      this.targetSpring.y + impact.y * 0.3,
      this.targetSpring.z
    );

    // Apply subtle roll lean around camera forward axis (strictly upright when reducedMotion is on)
    if (!reducedMotion && Math.abs(this.smoothedRollLean) > 1e-4) {
      const rx = -Math.sin(this.cameraYaw);
      const rz = Math.cos(this.cameraYaw);
      const s = Math.sin(this.smoothedRollLean);
      const c = Math.cos(this.smoothedRollLean);
      this.camera.up.set(rx * s, c, rz * s).normalize();
    } else {
      this.camera.up.set(0, 1, 0);
    }

    this.camera.position.copy(this.currentEye);
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.currentTarget);

    // Update GPU screen-door dither-clip occlusion fade uniforms (on foot + Medium/High/Ultra only)
    const ditherFadeActive =
      !inVehicle && !activeInterior && this.activeQuality.cameraOcclusionFadeEnabled;
    updateSharedCameraDitherUniforms(
      ditherFadeActive,
      this.currentEye.x,
      this.currentEye.y,
      this.currentEye.z,
      px,
      anchorElev + 16.5,
      py,
      14.5
    );
  }

  private updateRain3D(state: RenderWorldState, dt: number): void {
    const density = state.activeInterior ? 0 : state.environment.rainDensity;
    this.rainLines.visible = density > 0.02;
    if (!this.rainLines.visible) return;

    this.rainMat.opacity = 0.14 + Math.min(1, density) * 0.22;
    const cx = this.camera.position.x;
    const cy = this.camera.position.y;
    const cz = this.camera.position.z;
    const groundAtCam = getGroundHeight(cx, cz);
    const fall = (320 + Math.min(1, density) * 240) * dt;
    const windX = state.environment.rainWindX * 0.042;
    const windZ = (state.environment.rainWindZ ?? state.environment.rainWindX * 0.3) * 0.042;
    const driftX = windX * dt * 8.5;
    const driftZ = windZ * dt * 8.5;
    const activeCount = Math.floor(
      MAX_RAIN_STREAKS * Math.min(1, density) * this.activeQuality.rainScale
    );

    for (let i = 0; i < MAX_RAIN_STREAKS; i++) {
      const idx = i * 6;
      if (i >= activeCount) {
        this.rainPositions[idx + 1] = -999;
        this.rainPositions[idx + 4] = -999;
        continue;
      }
      let rx = this.rainPositions[idx] + driftX;
      let ry = this.rainPositions[idx + 1] - fall;
      let rz = this.rainPositions[idx + 2] + driftZ;

      if (ry < groundAtCam || Math.abs(rx - cx) > 330 || Math.abs(rz - cz) > 330) {
        rx = cx + ((((i * 197 + Math.floor(state.worldTime * 31)) % 1000) / 1000) - 0.5) * 600;
        ry = Math.max(groundAtCam + 120, cy + 160) + ((i * 53) % 120);
        rz = cz + ((((i * 353 + Math.floor(state.worldTime * 23)) % 1000) / 1000) - 0.5) * 600;
      }

      this.rainPositions[idx] = rx;
      this.rainPositions[idx + 1] = ry;
      this.rainPositions[idx + 2] = rz;
      this.rainPositions[idx + 3] = rx + windX;
      this.rainPositions[idx + 4] = ry - 20;
      this.rainPositions[idx + 5] = rz + windZ;
    }

    (this.rainLines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  private async initChennaiMacroLayer(): Promise<boolean> {
    if (this.disposed || typeof fetch !== 'function') return false;
    try {
      const ctrl = await loadChennaiMacroLayer(this.scene, './geo', this.modelRegistry);
      if (!ctrl || this.disposed) {
        ctrl?.dispose();
        return false;
      }
      this.chennaiMacro = ctrl;
      ctrl.setMacroMode(this.chennaiMacroMode);
      this.chennaiPlayable?.attachWorld(ctrl, this.modelRegistry);
      if (this.chennaiMacroMode) {
        const fx = this.chennaiPlayable ? this.chennaiPlayable.x : this.lastFocusX;
        const fz = this.chennaiPlayable ? this.chennaiPlayable.z : this.lastFocusZ;
        ctrl.updateFocus(fx, fz);
      }
      return true;
    } catch {
      return false;
    }
  }

  public ensureChennaiMacroLoaded(): Promise<boolean> {
    return this.chennaiMacroLoadPromise ?? Promise.resolve(false);
  }

  public getChennaiMacroMode(): boolean {
    return this.chennaiMacroMode;
  }

  public setChennaiMacroMode(enabled: boolean): void {
    this.chennaiMacroMode = enabled;
    for (let i = 0; i < this.coreStaticChildren.length; i++) {
      this.coreStaticChildren[i].visible = !enabled;
    }
    this.chunkStreamer.setVisible(!enabled);
    this.decals.group.visible = !enabled;
    this.hideoutGroup.visible = !enabled;
    if (this.landmarkDomeGroup) {
      this.landmarkDomeGroup.visible = !enabled;
    }
    if (this.customWorld) {
      this.customWorld.rootGroup.visible = !enabled;
    }
    if (this.madrasCity) {
      this.madrasCity.farHorizonGroup.visible =
        enabled ? false : this.activeQuality.farHorizonEnabled;
    }
    if (enabled) {
      this.playerRig.group.visible = false;
      this.waypointGroup.visible = false;
      for (const rig of this.vehicleRigs.values()) rig.group.visible = false;
      for (const rig of this.npcRigs.values()) rig.group.visible = false;
    }
    this.skyAtmosphere.group.scale.setScalar(enabled ? 12 : 1);
    this.chennaiMacro?.setMacroMode(enabled);
    if (this.chennaiPlayable) {
      this.chennaiPlayable.group.visible = enabled;
    }
    this.camera.near = enabled ? 1.2 : 2.0;
    this.camera.far = enabled ? 140_000 : 5_200;
    this.camera.updateProjectionMatrix();
    if (enabled) {
      this.lastFocusX = this.chennaiPlayable ? this.chennaiPlayable.x : this.chennaiMacroTargetX;
      this.lastFocusZ = this.chennaiPlayable ? this.chennaiPlayable.z : this.chennaiMacroTargetZ;
      if (this.chennaiMacro) {
        this.chennaiMacro.updateFocus(this.lastFocusX, this.lastFocusZ);
      }
    }
  }

  public setChennaiMacroFocus(x: number, z: number, distance?: number): void {
    this.chennaiMacroTargetX = Math.max(-18_000, Math.min(18_000, x));
    this.chennaiMacroTargetZ = Math.max(-28_000, Math.min(28_000, z));
    if (typeof distance === 'number' && Number.isFinite(distance)) {
      this.chennaiMacroDistance = Math.max(18, Math.min(18_000, distance));
    }
    if (this.chennaiMacro) {
      this.chennaiMacro.updateFocus(this.chennaiMacroTargetX, this.chennaiMacroTargetZ);
    }
  }

  public getChennaiMacroFocus(): { x: number; z: number; distance: number } {
    return {
      x: this.chennaiMacroTargetX,
      z: this.chennaiMacroTargetZ,
      distance: this.chennaiMacroDistance,
    };
  }

  public panChennaiMacro(dx: number, dz: number): void {
    const scale = Math.max(0.2, this.chennaiMacroDistance / 4200);
    this.setChennaiMacroFocus(
      this.chennaiMacroTargetX + dx * scale,
      this.chennaiMacroTargetZ + dz * scale
    );
  }

  public zoomChennaiMacro(factor: number): void {
    this.chennaiMacroDistance = Math.max(
      18,
      Math.min(18_000, this.chennaiMacroDistance * factor)
    );
  }

  public stepPlayableChennai(dt: number, input: PlayableChennaiInput): void {
    if (!this.chennaiPlayable) return;
    const now = performance.now();
    if (now - this.lastPlayableStepAt < 4) return;
    this.lastPlayableStepAt = now;
    const lookYaw = this.chennaiPlayable.yaw + this.userOrbitOffset;
    this.chennaiPlayable.step(dt, input, lookYaw);
  }

  public setChennaiOverview(enabled: boolean): void {
    if (!this.chennaiPlayable) return;
    this.chennaiPlayable.overview = enabled;
    if (enabled) {
      this.chennaiMacroTargetX = 0;
      this.chennaiMacroTargetZ = 0;
      this.chennaiMacroDistance = 12_000;
    } else {
      this.chennaiMacroDistance = 28;
      this.userOrbitOffset = 0;
    }
  }

  public getChennaiOverview(): boolean {
    return this.chennaiPlayable?.overview ?? false;
  }

  public toggleChennaiVehicle(): { entered: boolean; name: string } | null {
    return this.chennaiPlayable?.toggleEnterExitVehicle() ?? null;
  }

  public honkChennaiVehicle(): void {
    this.chennaiPlayable?.honk();
  }

  public teleportPlayableChennai(x: number, z: number, overview = false): void {
    if (!this.chennaiPlayable) return;
    this.chennaiPlayable.overview = overview;
    this.chennaiPlayable.teleportTo(x, z, true);
    this.chennaiMacroTargetX = this.chennaiPlayable.x;
    this.chennaiMacroTargetZ = this.chennaiPlayable.z;
    this.chennaiMacroDistance = overview ? 12_000 : 28;
    this.userOrbitOffset = 0;
    this.cameraInitialized = false;
  }

  public setPlayableChennaiWaypoint(pt: { x: number; z: number } | null): void {
    this.chennaiPlayable?.setWaypoint(pt);
  }

  public triggerChennaiService() {
    return this.chennaiPlayable?.triggerNearbyService() ?? null;
  }

  public setChennaiRaining(raining: boolean): void {
    this.chennaiPlayable?.setRaining(raining);
  }

  public getPlayableChennaiHud(): PlayableChennaiHudState | null {
    return this.chennaiPlayable?.getHudState() ?? null;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    try {
      this.unsubscribeModelLoad?.();
      this.unsubscribeModelLoad = null;
      for (const rig of this.vehicleRigs.values()) {
        if (rig.glassClonedForDamage) rig.glassMat.dispose();
      }
      this.vehicleSuspension.clear();
      this.charAnim.clear();
      this.csmRig.dispose(this.scene);
      this.nightLights.dispose(this.scene);
      this.decals.dispose();
      this.chunkStreamer.dispose();
      this.chennaiPlayable?.dispose();
      this.chennaiPlayable = null;
      this.chennaiMacro?.dispose();
      this.chennaiMacro = null;
      this.customWorld?.dispose();
      this.customWorld = null;
      this.interiors.dispose();
      this.textureBudget.dispose();
      this.stage2Pass?.dispose();
      this.stage3Pass?.dispose();
      this.stage5Pass?.dispose();
      this.sceneRenderTarget?.dispose();
      this.sceneDepthTex?.dispose();
      this.sceneBlitMat?.dispose();
      this.sceneBlitQuad?.dispose();
      this.eyeAdaptTarget?.dispose();
      this.eyeAdaptMat?.dispose();
      this.eyeAdaptQuad?.dispose();
      this.composer?.dispose();
      this.skyAtmosphere.dispose();
      this.atmosphereFx.dispose();
      this.materials.dispose();
      this.models.dispose();
      this.modelRegistry.dispose();
      this.envRT?.dispose();
      for (const g of this.disposableGeos) g.dispose();
      for (const m of this.disposableMats) m.dispose();
      this.renderer.dispose();
    } catch {
      // ignore teardown issues if WebGL context already lost
    }
  }
}
