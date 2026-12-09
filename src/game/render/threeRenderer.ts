import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { getAccessiblePalette } from '../accessibility';
import type { CharacterSpriteVariant } from '../assets/palette';
import { RenderWorldState, lerp, lerpAngle, normalizeAngle } from '../simTypes';
import type { BuildingRect, DistrictId } from '../types';
import {
  BAY_EAST_X,
  BUILDINGS,
  DISTRICT_SPLIT_X,
  DISTRICT_SPLIT_Y,
  FILM_REELS,
  LANDMARKS,
  LAUNDRY_LINES,
  PALM_TREES,
  ROADS,
  SEA_START_Y,
  SHOPS,
  STREET_LAMPS,
  STUNT_RAMPS,
  VEHICLE_SPECS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../worldData';
import { Renderer, ViewportSize } from './renderer';
import { createThreeMaterialLibrary, ThreeMaterialLibrary } from './threeMaterials';
import { CharacterRig, LighthouseRig, ThreeModelFactory, VehicleRig } from './threeModels';
import {
  computeChaseCameraPose,
  dampAngle,
  resolveCameraBuildingCollision,
  ViceCameraPreset,
} from './viceCamera';

// Pre-allocated math helpers (zero per-frame GC)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _ndc = new THREE.Vector2();
const _raycaster = new THREE.Raycaster();
const _aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -16);
const _hitPoint = new THREE.Vector3();
const _color = new THREE.Color();
const _dummy = new THREE.Object3D();

const MAX_RAIN_STREAKS = 520;
const MAX_PARTICLES = 180;
const MAX_BULLETS = 80;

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
 * Full 3D Three.js GTA Vice City-style third-person chase renderer behind the swappable Renderer interface.
 * Renders the entire 1987 Neon Monsoon coastal city in true 3D perspective with PBR materials,
 * RoomEnvironment reflections, glowing neon signs, composite 3D vehicles & articulated characters,
 * horizon fog, wet reflective roads, dynamic lights, and smooth chase-camera kinematics.
 */
export class ThreeRenderer implements Renderer {
  public readonly kind = 'webgl3d' as const;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly isSoftwareGl: boolean;
  private readonly materials: ThreeMaterialLibrary;
  private readonly models: ThreeModelFactory;
  private readonly envRT: THREE.WebGLRenderTarget;

  private readonly disposableGeos: THREE.BufferGeometry[] = [];
  private readonly disposableMats: THREE.Material[] = [];

  private viewW = 1280;
  private viewH = 720;
  private disposed = false;

  // Lighting & Atmosphere
  private readonly skyDome: THREE.Mesh;
  private readonly fog: THREE.FogExp2;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly dynamicLights: THREE.PointLight[] = [];

  // Static & interactive world refs
  private readonly reelMeshes: Array<{ id: string; mesh: THREE.Mesh; baseY: number }> = [];
  private readonly rampMats: Array<{ id: string; mat: THREE.MeshStandardMaterial }> = [];
  private readonly neonSignMats: Array<{ mat: THREE.MeshBasicMaterial; seed: number }> = [];
  private readonly shopRings: Array<{ mesh: THREE.Mesh; x: number; z: number }> = [];
  private lighthouseRig: LighthouseRig | null = null;
  private palmInstanced: THREE.InstancedMesh | null = null;

  // Dynamic entity pools
  private readonly vehicleRigs = new Map<number, VehicleRig>();
  private readonly npcRigs = new Map<number, CharacterRig>();
  private readonly npcVariants = new Map<number, CharacterSpriteVariant>();
  private readonly playerRig: CharacterRig;
  private playerOutfitCached: CharacterSpriteVariant = 'kai';

  private readonly waypointGroup = new THREE.Group();
  private readonly waypointBeamMat: THREE.MeshBasicMaterial;
  private readonly waypointRingMat: THREE.MeshBasicMaterial;
  private readonly waypointRingMesh: THREE.Mesh;

  private readonly bulletPool: THREE.Mesh[] = [];
  private readonly particlePool: THREE.Mesh[] = [];
  private readonly firePool: THREE.Mesh[] = [];
  private readonly thrownPool: THREE.Mesh[] = [];
  private readonly spikePool: THREE.Group[] = [];
  private readonly bodyPool: THREE.Mesh[] = [];
  private readonly stealthConePool: THREE.Mesh[] = [];
  private readonly sniperBeamPool: THREE.Mesh[] = [];

  // 3D rain curtain around the camera
  private readonly rainLines: THREE.LineSegments;
  private readonly rainPositions: Float32Array;
  private readonly rainMat: THREE.LineBasicMaterial;

  // GTA Vice City Third-Person Camera State
  private cameraYaw = 0;
  private userOrbitOffset = 0;
  private userPitchOffset = 0;
  private userOrbitHoldTimer = 0;
  private currentEye = new THREE.Vector3(520, 90, 2820);
  private currentTarget = new THREE.Vector3(520, 24, 2680);
  private cameraInitialized = false;
  private lastRenderTime = 0;

  constructor(canvas: HTMLCanvasElement, width: number, height: number, dpr: number) {
    this.isSoftwareGl = detectSoftwareWebGL();
    this.viewW = Math.max(320, Math.floor(width));
    this.viewH = Math.max(240, Math.floor(height));

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(dpr, 2));
    this.renderer.setSize(this.viewW, this.viewH, false);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2(0x16122c, 0.00072);
    this.scene.fog = this.fog;
    this.scene.background = new THREE.Color(0x0b0f1e);

    // Mandatory studio environment map for metallic car clearcoat & wet road reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(58, this.viewW / this.viewH, 4, 3800);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.materials = createThreeMaterialLibrary(maxAniso);
    this.models = new ThreeModelFactory(this.materials.contactShadowTex);

    // Sky dome
    const skyGeo = this.trackGeo(new THREE.SphereGeometry(2800, 24, 16));
    const skyMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: this.materials.skyTexture,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      })
    );
    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.skyDome.frustumCulled = false;
    this.scene.add(this.skyDome);

    // Balanced warm/cool lighting rig
    this.hemiLight = new THREE.HemisphereLight(0x6c88c4, 0x1e2838, 0.95);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffe0b2, 1.35);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 40;
    this.sunLight.shadow.camera.far = 1100;
    this.sunLight.shadow.camera.left = -360;
    this.sunLight.shadow.camera.right = 360;
    this.sunLight.shadow.camera.top = 360;
    this.sunLight.shadow.camera.bottom = -360;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    for (let i = 0; i < 4; i++) {
      const pl = new THREE.PointLight(0xff2e88, 0, 260, 1.7);
      this.scene.add(pl);
      this.dynamicLights.push(pl);
    }

    // Build static 3D city
    this.buildStaticCity();

    // Dedicated Player Rig
    this.playerRig = this.models.createCharacter('kai', false, !this.isSoftwareGl);
    this.scene.add(this.playerRig.group);

    // Objective Waypoint Beacon Column (classic tall glowing Vice City pillar)
    const beamGeo = this.trackGeo(new THREE.CylinderGeometry(16, 22, 320, 14, 1, true));
    beamGeo.translate(0, 160, 0);
    this.waypointBeamMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x00e5ff,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    const beamMesh = new THREE.Mesh(beamGeo, this.waypointBeamMat);
    const ringGeo = this.trackGeo(new THREE.RingGeometry(24, 34, 24));
    ringGeo.rotateX(-Math.PI / 2);
    this.waypointRingMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x00e5ff,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.waypointRingMesh = new THREE.Mesh(ringGeo, this.waypointRingMat);
    this.waypointRingMesh.position.y = 1.2;
    this.waypointGroup.add(beamMesh, this.waypointRingMesh);
    this.waypointGroup.visible = false;
    this.scene.add(this.waypointGroup);

    // Initialize dynamic object pools
    this.initPools();

    // 3D falling rain streak geometry
    this.rainPositions = new Float32Array(MAX_RAIN_STREAKS * 6);
    for (let i = 0; i < MAX_RAIN_STREAKS; i++) {
      const rx = (((i * 197) % 1000) / 1000 - 0.5) * 620;
      const ry = ((i * 73) % 280);
      const rz = (((i * 353) % 1000) / 1000 - 0.5) * 620;
      const idx = i * 6;
      this.rainPositions[idx] = rx;
      this.rainPositions[idx + 1] = ry;
      this.rainPositions[idx + 2] = rz;
      this.rainPositions[idx + 3] = rx - 2.5;
      this.rainPositions[idx + 4] = ry - 18;
      this.rainPositions[idx + 5] = rz - 1.2;
    }
    const rainGeo = this.trackGeo(new THREE.BufferGeometry());
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    this.rainMat = this.trackMat(
      new THREE.LineBasicMaterial({
        color: 0xaee6ff,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      })
    );
    this.rainLines = new THREE.LineSegments(rainGeo, this.rainMat);
    this.rainLines.frustumCulled = false;
    this.scene.add(this.rainLines);

    // Pre-warm shaders on hardware GPUs
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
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
    this.userPitchOffset = Math.max(-0.2, Math.min(0.42, this.userPitchOffset + deltaPitch));
    this.userOrbitHoldTimer = 2.4;
  }

  public screenToWorld(screenX: number, screenY: number): { x: number; y: number } | null {
    if (this.viewW <= 0 || this.viewH <= 0) return null;
    _ndc.set((screenX / this.viewW) * 2 - 1, -(screenY / this.viewH) * 2 + 1);
    _raycaster.setFromCamera(_ndc, this.camera);
    const hit = _raycaster.ray.intersectPlane(_aimPlane, _hitPoint);
    if (!hit) return null;
    return { x: _hitPoint.x, y: _hitPoint.z };
  }

  public resize(width: number, height: number, dpr: number): void {
    if (this.disposed) return;
    this.viewW = Math.max(320, Math.floor(width));
    this.viewH = Math.max(240, Math.floor(height));
    this.camera.aspect = this.viewW / this.viewH;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(dpr, 2));
    this.renderer.setSize(this.viewW, this.viewH, false);
  }

  public getViewportSize(): ViewportSize {
    return { width: this.viewW, height: this.viewH };
  }

  private buildStaticCity(): void {
    const cast = !this.isSoftwareGl;

    // 1. Vast Coastal Ocean extending to horizon (never floating void edges)
    const oceanGeo = this.trackGeo(new THREE.PlaneGeometry(18000, 18000));
    oceanGeo.rotateX(-Math.PI / 2);
    const ocean = new THREE.Mesh(oceanGeo, this.materials.oceanMat);
    ocean.position.set(WORLD_WIDTH * 0.5, -3.5, WORLD_HEIGHT * 0.5);
    ocean.receiveShadow = true;
    this.scene.add(ocean);

    // Land foundation slab under the city
    const landW = BAY_EAST_X - 80;
    const landH = SEA_START_Y - 100;
    const landGeo = this.trackGeo(new THREE.BoxGeometry(landW, 8, landH));
    const landMesh = new THREE.Mesh(landGeo, this.materials.seawallMat);
    landMesh.position.set(80 + landW / 2, -4.1, 100 + landH / 2);
    landMesh.receiveShadow = true;
    this.scene.add(landMesh);

    // 2. Four District Sidewalk Ground Zones
    const addDistrictGround = (district: DistrictId, x: number, y: number, w: number, h: number) => {
      const geo = this.trackGeo(new THREE.PlaneGeometry(w, h));
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, this.materials.groundMats[district]);
      mesh.position.set(x + w / 2, 0.05, y + h / 2);
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    };
    addDistrictGround('old_town', 120, 140, DISTRICT_SPLIT_X - 120, DISTRICT_SPLIT_Y - 140);
    addDistrictGround('film_street', DISTRICT_SPLIT_X, 140, BAY_EAST_X - DISTRICT_SPLIT_X, DISTRICT_SPLIT_Y - 140);
    addDistrictGround('harbour_row', 120, DISTRICT_SPLIT_Y, DISTRICT_SPLIT_X - 120, SEA_START_Y - DISTRICT_SPLIT_Y);
    addDistrictGround('marina_hills', DISTRICT_SPLIT_X, DISTRICT_SPLIT_Y, BAY_EAST_X - DISTRICT_SPLIT_X, SEA_START_Y - DISTRICT_SPLIT_Y);

    // Seawall promenade ledge along south bay & east bay
    const southWallGeo = this.trackGeo(new THREE.BoxGeometry(BAY_EAST_X - 100, 6, 20));
    const southWall = new THREE.Mesh(southWallGeo, this.materials.seawallMat);
    southWall.position.set(100 + (BAY_EAST_X - 100) / 2, -0.5, SEA_START_Y - 8);
    this.scene.add(southWall);

    const eastWallGeo = this.trackGeo(new THREE.BoxGeometry(20, 6, SEA_START_Y - 100));
    const eastWall = new THREE.Mesh(eastWallGeo, this.materials.seawallMat);
    eastWall.position.set(BAY_EAST_X - 8, -0.5, 100 + (SEA_START_Y - 100) / 2);
    this.scene.add(eastWall);

    // 3. Curbs & Glossy Wet Monsoon Roads
    for (const r of ROADS) {
      const curbGeo = this.trackGeo(new THREE.BoxGeometry(r.w + 18, 1.2, r.h + 18));
      const curb = new THREE.Mesh(curbGeo, this.materials.curbMat);
      curb.position.set(r.x + r.w / 2, 0.15, r.y + r.h / 2);
      curb.receiveShadow = true;
      this.scene.add(curb);

      const roadGeo = this.trackGeo(new THREE.PlaneGeometry(r.w, r.h));
      roadGeo.rotateX(-Math.PI / 2);
      const uv = roadGeo.attributes.uv;
      const repX = r.orientation === 'h' ? Math.max(1, r.w / 140) : 1;
      const repY = r.orientation === 'v' ? Math.max(1, r.h / 140) : 1;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, uv.getX(i) * repX, uv.getY(i) * repY);
      }
      const roadMesh = new THREE.Mesh(
        roadGeo,
        r.orientation === 'h' ? this.materials.roadMatH : this.materials.roadMatV
      );
      roadMesh.position.set(r.x + r.w / 2, 0.85, r.y + r.h / 2);
      roadMesh.receiveShadow = true;
      this.scene.add(roadMesh);
    }

    // 4. Multi-Story 3D Buildings, Rooftop Props & Glowing 1987 Dual-Script Neon Signs
    const acPositions: Array<{ x: number; y: number; z: number }> = [];
    const tankPositions: Array<{ x: number; y: number; z: number }> = [];

    for (const b of BUILDINGS) {
      const h = 76 + b.heightOffset * 4.2;
      const bGeo = this.trackGeo(new THREE.BoxGeometry(b.w, h, b.h));
      const sideMat = this.materials.facadeMats[b.district];
      const roofMat = this.materials.roofMats[b.district];

      // Scale side UVs per building so windows never stretch awkwardly
      const uvAttr = bGeo.attributes.uv;
      const normAttr = bGeo.attributes.normal;
      for (let i = 0; i < uvAttr.count; i++) {
        const nx = Math.abs(normAttr.getX(i));
        const ny = Math.abs(normAttr.getY(i));
        if (ny < 0.5) {
          const spanW = nx > 0.5 ? b.h : b.w;
          uvAttr.setXY(
            i,
            uvAttr.getX(i) * Math.max(1, Math.round(spanW / 90)),
            uvAttr.getY(i) * Math.max(1, Math.round(h / 78))
          );
        }
      }

      const bMesh = new THREE.Mesh(bGeo, [sideMat, sideMat, roofMat, roofMat, sideMat, sideMat]);
      bMesh.position.set(b.x + b.w / 2, h / 2, b.y + b.h / 2);
      bMesh.castShadow = cast;
      bMesh.receiveShadow = true;
      this.scene.add(bMesh);

      // Rooftop parapet ledge
      const paraGeo = this.trackGeo(new THREE.BoxGeometry(b.w + 4, 4.5, b.h + 4));
      const para = new THREE.Mesh(paraGeo, this.materials.curbMat);
      para.position.set(b.x + b.w / 2, h + 1.5, b.y + b.h / 2);
      this.scene.add(para);

      if (b.w >= 110 && b.h >= 72) {
        acPositions.push({ x: b.x + 28, y: h + 8, z: b.y + 28 });
        tankPositions.push({ x: b.x + b.w - 30, y: h + 11, z: b.y + 30 });
      }

      // Glowing 1987 Dual-Script Neon Sign mounted on the facade
      if (b.neonSign) {
        const sign = b.neonSign;
        const signTex = this.materials.createNeonSignTexture(sign.text, sign.subText, sign.color);
        const signW = Math.min(Math.max(92, sign.text.length * 8.5), Math.max(b.w, b.h) * 0.92);
        const signH = sign.subText ? 26 : 19;
        const signGeo = this.trackGeo(new THREE.PlaneGeometry(signW, signH));
        const signMat = this.trackMat(
          new THREE.MeshBasicMaterial({
            map: signTex,
            side: THREE.DoubleSide,
          })
        );
        const signMesh = new THREE.Mesh(signGeo, signMat);
        const sy = Math.min(h - 16, Math.max(36, h * 0.56));
        const pad = 3.5;

        if (sign.side === 'top') {
          signMesh.position.set(b.x + b.w / 2, sy, b.y - pad);
          signMesh.rotation.y = Math.PI;
        } else if (sign.side === 'left') {
          signMesh.position.set(b.x - pad, sy, b.y + b.h / 2);
          signMesh.rotation.y = -Math.PI / 2;
        } else if (sign.side === 'right') {
          signMesh.position.set(b.x + b.w + pad, sy, b.y + b.h / 2);
          signMesh.rotation.y = Math.PI / 2;
        } else {
          // South / street-facing default
          signMesh.position.set(b.x + b.w / 2, sy, b.y + b.h + pad);
        }
        this.scene.add(signMesh);
        this.neonSignMats.push({ mat: signMat, seed: b.x * 0.13 + b.y * 0.07 });
      }
    }

    // Instanced Rooftop AC Units & Water Tanks
    if (acPositions.length > 0) {
      const acGeo = this.trackGeo(new THREE.BoxGeometry(18, 12, 16));
      const acMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x5c7182, roughness: 0.65, metalness: 0.4 }));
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
      const tankGeo = this.trackGeo(new THREE.CylinderGeometry(11, 11, 18, 10));
      const tankMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x305875, roughness: 0.5, metalness: 0.35 }));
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

    // 5. Instanced Tropical Coastal Palm Trees (multi-part trunk + lush crown fronds)
    if (PALM_TREES.length > 0) {
      const trunkGeo = this.trackGeo(new THREE.CylinderGeometry(2.6, 5.2, 62, 7));
      trunkGeo.translate(0, 31, 0);
      const trunkMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x5c4230, roughness: 0.9, metalness: 0.02 }));
      const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, PALM_TREES.length);

      const crownGeo = this.trackGeo(new THREE.ConeGeometry(28, 14, 7));
      crownGeo.translate(0, 62, 0);
      const crownMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x1b6e4a, roughness: 0.78, metalness: 0.04 }));
      const crownInst = new THREE.InstancedMesh(crownGeo, crownMat, PALM_TREES.length);
      const crownTopGeo = this.trackGeo(new THREE.ConeGeometry(20, 12, 6));
      crownTopGeo.translate(0, 68, 0);
      const crownTopInst = new THREE.InstancedMesh(crownTopGeo, crownMat, PALM_TREES.length);

      PALM_TREES.forEach((palm, idx) => {
        const s = 0.85 + (palm.r / 24) * 0.3;
        const leanX = Math.sin(palm.x * 0.05) * 0.1;
        const leanZ = Math.cos(palm.y * 0.05) * 0.1;
        _dummy.position.set(palm.x, 0, palm.y);
        _dummy.rotation.set(leanX, (idx * 1.1) % (Math.PI * 2), leanZ);
        _dummy.scale.set(s, s, s);
        _dummy.updateMatrix();
        trunkInst.setMatrixAt(idx, _dummy.matrix);
        crownInst.setMatrixAt(idx, _dummy.matrix);
        crownTopInst.setMatrixAt(idx, _dummy.matrix);
        _color.setHex(idx % 3 === 0 ? 0x1d7a52 : idx % 3 === 1 ? 0x24824d : 0x176342);
        crownInst.setColorAt(idx, _color);
      });
      trunkInst.instanceMatrix.needsUpdate = true;
      crownInst.instanceMatrix.needsUpdate = true;
      crownTopInst.instanceMatrix.needsUpdate = true;
      if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
      trunkInst.computeBoundingSphere();
      crownInst.computeBoundingSphere();
      crownTopInst.computeBoundingSphere();
      this.scene.add(trunkInst, crownInst, crownTopInst);
      this.palmInstanced = crownInst;
    }

    // 6. Instanced Streetlamps (poles + glowing sodium/neon globes)
    if (STREET_LAMPS.length > 0) {
      const poleGeo = this.trackGeo(new THREE.CylinderGeometry(1.3, 1.8, 52, 6));
      poleGeo.translate(0, 26, 0);
      const poleMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x354656, roughness: 0.45, metalness: 0.72 }));
      const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, STREET_LAMPS.length);

      const globeGeo = this.trackGeo(new THREE.SphereGeometry(4.2, 8, 6));
      globeGeo.translate(0, 53, 0);
      const globeMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff }));
      const globeInst = new THREE.InstancedMesh(globeGeo, globeMat, STREET_LAMPS.length);

      STREET_LAMPS.forEach((lamp, idx) => {
        _dummy.position.set(lamp.x, 0, lamp.y);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        poleInst.setMatrixAt(idx, _dummy.matrix);
        globeInst.setMatrixAt(idx, _dummy.matrix);
        _color.setHex(parseHex(lamp.color, 0xff9e3d));
        globeInst.setColorAt(idx, _color);
      });
      poleInst.instanceMatrix.needsUpdate = true;
      globeInst.instanceMatrix.needsUpdate = true;
      if (globeInst.instanceColor) globeInst.instanceColor.needsUpdate = true;
      poleInst.computeBoundingSphere();
      globeInst.computeBoundingSphere();
      this.scene.add(poleInst, globeInst);
    }

    // 7. Stunt Ramps (3D angled wedges)
    for (const ramp of STUNT_RAMPS) {
      const shape = new THREE.Shape();
      shape.moveTo(-ramp.length / 2, 0);
      shape.lineTo(ramp.length / 2, 0);
      shape.lineTo(ramp.length / 2, 16);
      shape.closePath();
      const geo = this.trackGeo(
        new THREE.ExtrudeGeometry(shape, { depth: ramp.width, bevelEnabled: false })
      );
      geo.translate(0, 0, -ramp.width / 2);
      const mat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xff9e3d,
          emissive: 0xff6b1a,
          emissiveIntensity: 0.35,
          roughness: 0.45,
          metalness: 0.3,
        })
      );
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(ramp.x, 0.8, ramp.y);
      mesh.rotation.y = -ramp.angle;
      this.scene.add(mesh);
      this.rampMats.push({ id: ramp.id, mat });
    }

    // 8. Spinning Golden 1987 Film Reels
    const reelGeo = this.trackGeo(new THREE.TorusGeometry(9, 2.8, 8, 16));
    const reelMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffd166,
        emissive: 0xff9e3d,
        emissiveIntensity: 0.65,
        roughness: 0.25,
        metalness: 0.85,
      })
    );
    for (const reel of FILM_REELS) {
      const mesh = new THREE.Mesh(reelGeo, reelMat);
      mesh.position.set(reel.x, 18, reel.y);
      this.scene.add(mesh);
      this.reelMeshes.push({ id: reel.id, mesh, baseY: 18 });
    }

    // 9. Shop & Safehouse Glowing Entrance Rings
    const shopRingGeo = this.trackGeo(new THREE.RingGeometry(18, 25, 22));
    shopRingGeo.rotateX(-Math.PI / 2);
    for (const shop of SHOPS) {
      const mat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: parseHex(shop.accent, 0x00e5ff),
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      const ring = new THREE.Mesh(shopRingGeo, mat);
      ring.position.set(shop.x, 1.3, shop.y);
      this.scene.add(ring);
      this.shopRings.push({ mesh: ring, x: shop.x, z: shop.y });
    }

    // 10. Hanging Old Town Laundry Lines
    const linePts: number[] = [];
    for (const line of LAUNDRY_LINES) {
      linePts.push(line.x1, 56, line.y1, line.x2, 56, line.y2);
    }
    if (linePts.length > 0) {
      const lGeo = this.trackGeo(new THREE.BufferGeometry());
      lGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePts, 3));
      const lMat = this.trackMat(new THREE.LineBasicMaterial({ color: 0xc8dce6, transparent: true, opacity: 0.45 }));
      this.scene.add(new THREE.LineSegments(lGeo, lMat));
    }

    // 11. Marina Lighthouse Landmark
    const lh = LANDMARKS.lighthouse;
    if (lh) {
      this.lighthouseRig = this.models.createLighthouse();
      this.lighthouseRig.group.position.set(lh.x, 0, lh.y + 38);
      this.scene.add(this.lighthouseRig.group);
    }
  }

  private initPools(): void {
    const bulletGeo = this.trackGeo(new THREE.BoxGeometry(18, 1.8, 1.8));
    for (let i = 0; i < MAX_BULLETS; i++) {
      const mat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xffd166 }));
      const mesh = new THREE.Mesh(bulletGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.bulletPool.push(mesh);
    }

    const partGeo = this.trackGeo(new THREE.SphereGeometry(3.2, 6, 6));
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const mat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xff9e3d, transparent: true, opacity: 0.9 }));
      const mesh = new THREE.Mesh(partGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.particlePool.push(mesh);
    }

    const fireGeo = this.trackGeo(new THREE.CylinderGeometry(1, 1.15, 16, 12, 1, true));
    fireGeo.translate(0, 8, 0);
    for (let i = 0; i < 12; i++) {
      const mat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xff6b35,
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

    const thrownGeo = this.trackGeo(new THREE.SphereGeometry(4.5, 8, 6));
    for (let i = 0; i < 12; i++) {
      const mat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xff9e3d }));
      const mesh = new THREE.Mesh(thrownGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.thrownPool.push(mesh);
    }

    const spikeBarGeo = this.trackGeo(new THREE.BoxGeometry(1, 2.5, 1));
    const spikeMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x263544, roughness: 0.4, metalness: 0.8 }));
    const hazardMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xff9e3d }));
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

    const bodyGeo = this.trackGeo(new THREE.BoxGeometry(18, 4, 10));
    for (let i = 0; i < 24; i++) {
      const mat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x3d4b59, transparent: true, opacity: 0.9 }));
      const mesh = new THREE.Mesh(bodyGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.bodyPool.push(mesh);
    }

    // Stealth vision cone pool
    const coneGeo = this.trackGeo(new THREE.CircleGeometry(1, 14, -0.54, 1.08));
    coneGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 16; i++) {
      const mat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x00e5ff,
          transparent: true,
          opacity: 0.22,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      const mesh = new THREE.Mesh(coneGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.stealthConePool.push(mesh);
    }

    const laserGeo = this.trackGeo(new THREE.BoxGeometry(440, 1.4, 1.4));
    laserGeo.translate(220, 0, 0);
    for (let i = 0; i < 8; i++) {
      const mat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xff2e88,
          transparent: true,
          opacity: 0.75,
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

    const t = Math.max(0, Math.min(1, alpha));
    const env = state.environment;
    const reducedFlashing = Boolean(state.settings.reducedFlashing);
    const cbPalette = getAccessiblePalette(state.settings.colorblindMode);

    // 1. Update procedural materials, sky dome & lighting for time-of-day + monsoon weather
    this.materials.updateEnvironmentMaterials(env.wetness, env.nightLightStrength, state.worldTime, env.clockHours);
    this.updateAtmosphereAndLights(state, t);

    // 2. Sync 3D Vehicles
    const activeVehIds = new Set<number>();
    let lightIdx = 0;
    const px = lerp(state.player.prevX, state.player.x, t);
    const py = lerp(state.player.prevY, state.player.y, t);

    let playerVehSpeedRatio = 0;
    let playerVehElev = 0;
    let playerVehAngle = lerpAngle(state.player.prevAngle, state.player.angle, t);
    let playerVehVx = state.player.vx;
    let playerVehVy = state.player.vy;

    for (const v of state.vehicles) {
      activeVehIds.add(v.id);
      const vx = lerp(v.prevX, v.x, t);
      const vy = lerp(v.prevY, v.y, t);
      const vAngle = lerpAngle(v.prevAngle, v.angle, t);

      let rig = this.vehicleRigs.get(v.id);
      if (!rig || rig.kind !== v.kind) {
        if (rig) this.scene.remove(rig.group);
        rig = this.models.createVehicle(v.kind, !this.isSoftwareGl);
        this.scene.add(rig.group);
        this.vehicleRigs.set(v.id, rig);
      }

      const air = v.airTimer > 0 ? Math.sin((v.airTimer / 0.85) * Math.PI) : 0;
      const spec = VEHICLE_SPECS[v.kind];
      const baseElev = spec.isBoat ? -2.2 + Math.sin(state.worldTime * 3.5 + v.id) * 0.9 : 0.8;
      const elev = baseElev + air * 52;

      rig.group.visible = true;
      rig.group.position.set(vx, elev, vy);
      rig.group.rotation.set(0, -vAngle, air > 0.05 ? air * 0.22 : 0);

      // Spin wheels based on vehicle speed
      const spd = Math.hypot(v.vx, v.vy);
      const wheelSpin = (spd * dt) / 5.6;
      for (const w of rig.wheels) {
        w.rotation.z -= wheelSpin;
      }

      // Hit flash tint
      if (v.hitFlash > 0) {
        rig.chassisMat.emissive.setHex(0xffffff);
        rig.chassisMat.emissiveIntensity = 0.65;
      } else {
        rig.chassisMat.emissive.setHex(0x000000);
        rig.chassisMat.emissiveIntensity = 0;
      }

      // Headlights on at dusk/night
      const hlOn = env.nightLightStrength > 0.16;
      for (const cone of rig.headlightCones) {
        cone.visible = hlOn;
      }

      // Speedboat wake foam
      if (rig.wakeMesh) {
        rig.wakeMesh.visible = spd > 35;
        rig.wakeMesh.scale.x = 0.6 + Math.min(1.6, spd / 200);
      }

      // Police siren strobe lights
      if (v.isPolice && rig.sirenRedMat && rig.sirenBlueMat) {
        const activeSiren = state.wantedLevel > 0 || v.driverIsPlayer;
        const phase = reducedFlashing ? 0.5 : Math.sin(v.sirenPhase);
        rig.sirenRedMat.color.setHex(
          activeSiren && phase >= 0 ? cbPalette.sirenPrimaryHex : 0x3b1018
        );
        rig.sirenBlueMat.color.setHex(
          activeSiren && (reducedFlashing || phase < 0) ? cbPalette.sirenSecondaryHex : 0x0b263b
        );

        if (activeSiren && lightIdx < this.dynamicLights.length && Math.hypot(vx - px, vy - py) < 560) {
          const pl = this.dynamicLights[lightIdx++];
          pl.position.set(vx, 28, vy);
          pl.color.setHex(
            reducedFlashing || phase < 0 ? cbPalette.sirenSecondaryHex : cbPalette.sirenPrimaryHex
          );
          pl.intensity = reducedFlashing ? 450 : 750;
          pl.distance = 240;
        }
      }

      if (v.id === state.player.vehicleId) {
        playerVehSpeedRatio = Math.min(1, spd / Math.max(120, spec.maxSpeed));
        playerVehElev = elev;
        playerVehAngle = vAngle;
        playerVehVx = v.vx;
        playerVehVy = v.vy;
      }
    }

    for (const [id, rig] of this.vehicleRigs) {
      if (!activeVehIds.has(id)) {
        this.scene.remove(rig.group);
        this.vehicleRigs.delete(id);
      }
    }

    // 3. Sync 3D NPCs + Stealth Vision Cones + Sniper Lasers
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
        rig = this.models.createCharacter(variant, npc.role === 'boss', !this.isSoftwareGl);
        this.scene.add(rig.group);
        this.npcRigs.set(npc.id, rig);
        this.npcVariants.set(npc.id, variant);
      }

      rig.group.position.set(nx, 0.8, ny);
      rig.group.rotation.y = -nAngle;

      // Walking limb swing
      const moving = Math.hypot(npc.vx, npc.vy) > 12;
      const swing = moving ? Math.sin((npc.walkCycle ?? state.worldTime * 8) * 1.4) * 0.65 : 0;
      rig.leftLeg.rotation.z = swing;
      rig.rightLeg.rotation.z = -swing;
      rig.leftArm.rotation.z = -swing * 0.7;
      rig.rightArm.rotation.z = (npc.shootAnimTimer ?? 0) > 0 ? 1.45 : swing * 0.7;

      // Hit flash
      if (npc.hitFlash > 0) {
        rig.shirtMat.emissive.setHex(0xffffff);
        rig.shirtMat.emissiveIntensity = 0.85;
      } else {
        rig.shirtMat.emissive.setHex(0x000000);
        rig.shirtMat.emissiveIntensity = 0;
      }

      // Weapon & monsoon umbrella
      this.models.updateCharacterWeaponVisual(rig, npc.weapon);
      rig.umbrellaGroup.visible = Boolean(npc.hasUmbrella);
      if (npc.hasUmbrella) {
        rig.umbrellaCanopyMat.color.setHex(parseHex(npc.umbrellaColor, 0xff2e88));
      }

      // Tactical ground ring colors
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

      // Stealth vision cone on ground
      if (npc.isStealthGuard && coneIdx < this.stealthConePool.length) {
        const cone = this.stealthConePool[coneIdx++];
        const range = npc.visionRange ?? 215;
        const alert = npc.alertLevel ?? 0;
        cone.visible = true;
        cone.position.set(nx, 1.35, ny);
        cone.rotation.y = -nAngle;
        cone.scale.set(range, 1, range);
        (cone.material as THREE.MeshBasicMaterial).color.setHex(
          alert > 60 ? 0xff2e88 : alert > 10 ? 0xff9e3d : 0x00e5ff
        );
      }

      // Sniper laser sight
      if (npc.archetype === 'sniper' && (npc.sniperCharge ?? 0) > 0.05 && sniperIdx < this.sniperBeamPool.length) {
        const beam = this.sniperBeamPool[sniperIdx++];
        beam.visible = true;
        beam.position.set(nx, 16, ny);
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
    for (let i = coneIdx; i < this.stealthConePool.length; i++) this.stealthConePool[i].visible = false;
    for (let i = sniperIdx; i < this.sniperBeamPool.length; i++) this.sniperBeamPool[i].visible = false;

    // 4. Sync 3D Player Character (Kai)
    if (state.mode !== 'TITLE_DEMO' && state.player.vehicleId === null) {
      const p = state.player;
      const pAngle = lerpAngle(p.prevAngle, p.angle, t);
      const outfit = (state.playerOutfit ?? 'kai') as CharacterSpriteVariant;
      if (outfit !== this.playerOutfitCached) {
        this.playerOutfitCached = outfit;
        const pal = this.models.resolveCharacterPalette(outfit);
        this.playerRig.shirtMat.color.setHex(pal.shirt);
        this.playerRig.pantsMat.color.setHex(pal.pants);
      }

      this.playerRig.group.visible = true;
      this.playerRig.group.position.set(px, 0.8, py);
      this.playerRig.group.rotation.y = -pAngle;

      const moving = Math.hypot(p.vx, p.vy) > 10;
      const dodging = (p.dodgeTimer ?? 0) > 0;
      const swing = moving ? Math.sin(p.walkCycle * 1.45) * 0.72 : 0;
      this.playerRig.leftLeg.rotation.z = swing;
      this.playerRig.rightLeg.rotation.z = -swing;
      this.playerRig.leftArm.rotation.z = -swing * 0.75;
      this.playerRig.rightArm.rotation.z =
        p.meleeSwingTimer > 0
          ? 1.9 * Math.sin((p.meleeSwingTimer / 0.2) * Math.PI)
          : (p.shootAnimTimer ?? 0) > 0
            ? 1.5
            : swing * 0.75;
      this.playerRig.bodyGroup.rotation.z = dodging ? -0.55 : 0;
      this.playerRig.bodyGroup.position.y = dodging ? 2.5 : 0;

      if (p.hitFlash > 0) {
        this.playerRig.shirtMat.emissive.setHex(0xffffff);
        this.playerRig.shirtMat.emissiveIntensity = 0.85;
      } else {
        this.playerRig.shirtMat.emissive.setHex(0x000000);
        this.playerRig.shirtMat.emissiveIntensity = 0;
      }
      this.models.updateCharacterWeaponVisual(this.playerRig, p.weapon);
      this.playerRig.ringMesh.visible = true;
      this.playerRig.ringMat.color.setHex(dodging ? 0x00e5ff : 0x38bdf8);
      this.playerRig.ringMat.opacity = dodging ? 0.95 : 0.45;
    } else {
      this.playerRig.group.visible = false;
    }

    // 5. Sync Collectibles, Ramps, Shops, Waypoint Pillar & Lighthouse Beam
    for (const rl of this.reelMeshes) {
      const collected = state.save.collectedReels.includes(rl.id);
      rl.mesh.visible = !collected;
      if (!collected) {
        rl.mesh.rotation.y = state.worldTime * 2.4;
        rl.mesh.position.y = rl.baseY + Math.sin(state.worldTime * 4 + rl.mesh.position.x) * 3;
      }
    }
    for (const rm of this.rampMats) {
      const done = state.save.completedJumps.includes(rm.id);
      rm.mat.color.setHex(done ? 0x00e5ff : 0xff9e3d);
      rm.mat.emissive.setHex(done ? 0x0099bb : 0xff6b1a);
    }
    for (const sr of this.shopRings) {
      const pulse = 1 + Math.sin(state.worldTime * 3.4 + sr.x * 0.02) * 0.1;
      sr.mesh.scale.set(pulse, 1, pulse);
    }
    for (const ns of this.neonSignMats) {
      const flicker = reducedFlashing ? 1 : 0.88 + Math.sin(state.worldTime * 8 + ns.seed) * 0.12;
      ns.mat.opacity = flicker;
    }
    if (this.lighthouseRig) {
      this.lighthouseRig.beamPivot.rotation.y = -state.worldTime * 0.65;
      this.lighthouseRig.beamMat.opacity = 0.2 * env.nightLightStrength;
      this.lighthouseRig.beamPivot.visible = env.nightLightStrength > 0.15;
    }

    // Objective Waypoint Beacon Column
    if (state.waypoint) {
      const isCustom = !state.hasActiveMission && state.hasCustomWaypoint;
      const col = isCustom ? 0xffd166 : 0x00e5ff;
      this.waypointGroup.visible = true;
      this.waypointGroup.position.set(state.waypoint.x, 0, state.waypoint.y);
      this.waypointBeamMat.color.setHex(col);
      this.waypointRingMat.color.setHex(col);
      const pulse = 0.85 + Math.sin(state.worldTime * 4.5) * 0.25;
      this.waypointRingMesh.scale.set(pulse, 1, pulse);
    } else {
      this.waypointGroup.visible = false;
    }

    // 6. Bullets, Fire Zones, Thrown Projectiles, Particles, Spike Strips, Downed Bodies, Muzzle Lights
    let bIdx = 0;
    for (const b of state.bullets) {
      if (bIdx >= this.bulletPool.length) break;
      const mesh = this.bulletPool[bIdx++];
      const bx = lerp(b.prevX, b.x, t);
      const by = lerp(b.prevY, b.y, t);
      mesh.visible = true;
      mesh.position.set(bx, 15.5, by);
      mesh.rotation.y = -Math.atan2(b.vy, b.vx);
      (mesh.material as THREE.MeshBasicMaterial).color.setHex(parseHex(b.color, 0xffd166));
    }
    for (let i = bIdx; i < this.bulletPool.length; i++) this.bulletPool[i].visible = false;

    let fIdx = 0;
    if (state.fireZones) {
      for (const fz of state.fireZones) {
        if (fIdx >= this.firePool.length) break;
        const mesh = this.firePool[fIdx++];
        const ratio = Math.max(0, Math.min(1, fz.life / fz.maxLife));
        const flick = 0.88 + Math.sin(state.worldTime * 18 + fz.x) * 0.14;
        mesh.visible = true;
        mesh.position.set(fz.x, 1, fz.y);
        mesh.scale.set(fz.radius * flick, 0.8 + ratio * 0.8, fz.radius * flick);
        (mesh.material as THREE.MeshBasicMaterial).opacity = 0.55 * ratio;
        if (lightIdx < this.dynamicLights.length) {
          const pl = this.dynamicLights[lightIdx++];
          pl.position.set(fz.x, 22, fz.y);
          pl.color.setHex(0xff6b35);
          pl.intensity = 900 * ratio;
          pl.distance = 220;
        }
      }
    }
    for (let i = fIdx; i < this.firePool.length; i++) this.firePool[i].visible = false;

    let thIdx = 0;
    if (state.thrownProjectiles) {
      for (const pr of state.thrownProjectiles) {
        if (thIdx >= this.thrownPool.length) break;
        const mesh = this.thrownPool[thIdx++];
        mesh.visible = true;
        mesh.position.set(pr.x, 10 + pr.z * 0.85, pr.y);
        (mesh.material as THREE.MeshBasicMaterial).color.setHex(
          pr.kind === 'molotov' ? 0xff9e3d : 0x10b981
        );
      }
    }
    for (let i = thIdx; i < this.thrownPool.length; i++) this.thrownPool[i].visible = false;

    let pIdx = 0;
    for (const part of state.particles) {
      if (pIdx >= this.particlePool.length) break;
      const mesh = this.particlePool[pIdx++];
      const ratio = Math.max(0, part.life / part.maxLife);
      mesh.visible = true;
      const yLift = part.kind === 'smoke' ? 8 + (1 - ratio) * 24 : 12 + (1 - ratio) * 10;
      mesh.position.set(part.x, yLift, part.y);
      const sc = Math.max(0.35, (part.size / 3.5) * (part.kind === 'smoke' ? 1.5 - ratio * 0.5 : ratio));
      mesh.scale.setScalar(sc);
      const pm = mesh.material as THREE.MeshBasicMaterial;
      pm.color.setHex(parseHex(part.color, 0xff9e3d));
      pm.opacity = part.kind === 'smoke' ? ratio * 0.48 : ratio;
    }
    for (let i = pIdx; i < this.particlePool.length; i++) this.particlePool[i].visible = false;

    let spIdx = 0;
    for (const strip of state.spikeStrips) {
      if (spIdx >= this.spikePool.length) break;
      const g = this.spikePool[spIdx++];
      g.visible = true;
      g.position.set(strip.x, 0.8, strip.y);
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
      mesh.position.set(body.x, 2.2, body.y);
      (mesh.material as THREE.MeshStandardMaterial).opacity = Math.min(1, body.life / 1.5);
    }
    for (let i = dbIdx; i < this.bodyPool.length; i++) this.bodyPool[i].visible = false;

    // Muzzle flash dynamic point lights
    for (const mf of state.muzzleFlashes) {
      if (lightIdx >= this.dynamicLights.length) break;
      const ratio = Math.max(0, mf.life / mf.maxLife);
      const pl = this.dynamicLights[lightIdx++];
      pl.position.set(mf.x, 18, mf.y);
      pl.color.setHex(parseHex(mf.color, 0xffd166));
      pl.intensity = 1200 * ratio;
      pl.distance = 220;
    }
    for (let i = lightIdx; i < this.dynamicLights.length; i++) {
      this.dynamicLights[i].intensity = 0;
    }

    // 7. Update GTA Vice City Third-Person Camera
    this.updateViceCamera(state, t, dt, px, py, playerVehAngle, playerVehSpeedRatio, playerVehElev, playerVehVx, playerVehVy);

    // Keep Sky Dome & Rain Curtain centered on camera
    this.skyDome.position.copy(this.camera.position);
    this.updateRain3D(state, dt);

    // Subtle palm crown sway in monsoon breeze
    if (this.palmInstanced) {
      this.palmInstanced.position.x = Math.sin(state.worldTime * 2.1) * 1.4;
    }

    // 8. Submit WebGL 3D draw call
    this.renderer.render(this.scene, this.camera);
  }

  private updateAtmosphereAndLights(state: RenderWorldState, alpha: number): void {
    const env = state.environment;
    const h = ((env.clockHours % 24) + 24) % 24;
    const night = env.nightLightStrength;

    // Horizon fog color synced to Vice City time of day
    if (h >= 5.2 && h < 8.0) {
      this.fog.color.setHex(0x4b2a47); // sunrise pink-plum
    } else if (h >= 8.0 && h < 16.5) {
      this.fog.color.setHex(env.weather === 'heavy_monsoon' ? 0x263d4d : 0x5c8ea6);
    } else if (h >= 16.5 && h < 19.8) {
      this.fog.color.setHex(0x52214b); // Vice City sunset magenta-purple
    } else {
      this.fog.color.setHex(0x131129); // Neon Monsoon Night indigo
    }
    this.fog.density = env.weather === 'heavy_monsoon' ? 0.00098 : 0.00068;

    // Warm/cool directional sun + cool hemisphere sky fill
    const daylight = 1 - night;
    this.hemiLight.intensity = 0.72 + daylight * 0.65;
    this.hemiLight.color.setHex(night > 0.5 ? 0x5868b8 : 0x9bd4ff);
    this.hemiLight.groundColor.setHex(night > 0.5 ? 0x1b2436 : 0x3b4852);

    this.sunLight.intensity = 0.65 + daylight * 1.45;
    this.sunLight.color.setHex(
      h >= 16.5 && h < 19.8 ? 0xff8a65 : night > 0.5 ? 0x7cb8ff : 0xfff0d4
    );

    const focusX = state.mode === 'TITLE_DEMO' || state.mode === 'CUTSCENE'
      ? lerp(state.cam.prevX, state.cam.x, alpha)
      : lerp(state.player.prevX, state.player.x, alpha);
    const focusZ = state.mode === 'TITLE_DEMO' || state.mode === 'CUTSCENE'
      ? lerp(state.cam.prevY, state.cam.y, alpha)
      : lerp(state.player.prevY, state.player.y, alpha);

    const sunArc = ((h - 6) / 12) * Math.PI;
    const sunDx = night > 0.6 ? -180 : Math.cos(sunArc) * 280;
    const sunDy = night > 0.6 ? 320 : Math.max(140, Math.sin(sunArc) * 380);
    this.sunLight.position.set(focusX + sunDx, sunDy, focusZ - 210);
    this.sunLight.target.position.set(focusX, 0, focusZ);
    this.sunLight.target.updateMatrixWorld();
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
    const shakeAmt = state.settings.screenShake === false ? 0 : state.cam.shake;
    const shakeX = shakeAmt > 0 ? Math.sin(state.worldTime * 97.3) * shakeAmt * 0.45 : 0;
    const shakeY = shakeAmt > 0 ? Math.cos(state.worldTime * 83.7) * shakeAmt * 0.35 : 0;

    if (state.mode === 'TITLE_DEMO') {
      // Sweeping 3D Vice City street-level / skyline neon cruise
      const cx = lerp(state.cam.prevX, state.cam.x, alpha);
      const cz = lerp(state.cam.prevY, state.cam.y, alpha);
      const orbitA = state.worldTime * 0.16;
      _v1.set(cx + Math.cos(orbitA) * 250, 118 + Math.sin(state.worldTime * 0.35) * 24, cz + Math.sin(orbitA) * 250);
      _v2.set(cx, 32, cz);
      this.camera.position.lerp(_v1, this.cameraInitialized ? 1 - Math.exp(-3.5 * dt) : 1);
      this.currentTarget.lerp(_v2, this.cameraInitialized ? 1 - Math.exp(-4.5 * dt) : 1);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 60, 5, dt);
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(this.currentTarget);
      this.cameraInitialized = true;
      return;
    }

    if (state.mode === 'CUTSCENE') {
      const cx = lerp(state.cam.prevX, state.cam.x, alpha);
      const cz = lerp(state.cam.prevY, state.cam.y, alpha);
      const sweep = Math.sin(state.worldTime * 0.32) * 0.55;
      _v1.set(cx + Math.cos(sweep + 1.1) * 165, 62, cz + Math.sin(sweep + 1.1) * 165);
      _v2.set(cx, 22, cz);
      this.camera.position.lerp(_v1, this.cameraInitialized ? 1 - Math.exp(-4.0 * dt) : 1);
      this.currentTarget.lerp(_v2, this.cameraInitialized ? 1 - Math.exp(-5.0 * dt) : 1);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 54, 5, dt);
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(this.currentTarget);
      this.cameraInitialized = true;
      return;
    }

    // Active PLAYING mode — GTA Vice City Third-Person Behind-the-Back / Chase Camera
    const inVehicle = state.player.vehicleId !== null;
    const preset: ViceCameraPreset = state.settings.cameraPreset ?? 'chase_close';

    if (this.userOrbitHoldTimer > 0) {
      this.userOrbitHoldTimer = Math.max(0, this.userOrbitHoldTimer - dt);
    }

    if (inVehicle) {
      // Smoothly swing behind the car's nose (with velocity drift blend when driving forward)
      const speed = Math.hypot(playerVehVx, playerVehVy);
      const forwardDot = playerVehVx * Math.cos(playerVehAngle) + playerVehVy * Math.sin(playerVehAngle);
      let desiredCarYaw = playerVehAngle;
      if (speed > 45 && forwardDot > 20) {
        const velAngle = Math.atan2(playerVehVy, playerVehVx);
        desiredCarYaw = lerpAngle(playerVehAngle, velAngle, 0.35);
      }

      if (this.userOrbitHoldTimer <= 0 && speed > 30) {
        this.userOrbitOffset = dampAngle(this.userOrbitOffset, 0, 2.8, dt);
        this.userPitchOffset = THREE.MathUtils.damp(this.userPitchOffset, 0, 2.8, dt);
      }

      const targetYaw = normalizeAngle(desiredCarYaw + this.userOrbitOffset);
      this.cameraYaw = this.cameraInitialized
        ? dampAngle(this.cameraYaw, targetYaw, 5.2, dt)
        : targetYaw;
    } else {
      // On foot: user orbit directly drives yaw, plus gentle follow when running
      const baseFootYaw = normalizeAngle(this.cameraYaw + this.userOrbitOffset);
      if (Math.abs(this.userOrbitOffset) > 1e-4) {
        this.cameraYaw = baseFootYaw;
        this.userOrbitOffset = 0;
      } else if (!this.cameraInitialized) {
        this.cameraYaw = lerpAngle(state.player.prevAngle, state.player.angle, alpha);
      }
    }

    const pose = computeChaseCameraPose({
      anchorX: px,
      anchorY: py,
      anchorElevation: inVehicle ? playerVehElev : 0,
      yaw: this.cameraYaw,
      inVehicle,
      speedRatio: inVehicle ? playerVehSpeedRatio : 0,
      preset,
      pitchOffset: this.userPitchOffset,
    });

    const safeEye = resolveCameraBuildingCollision(
      px,
      py,
      pose.eyeX,
      pose.eyeY,
      pose.eyeZ,
      BUILDINGS as readonly BuildingRect[]
    );

    _v1.set(safeEye.eyeX + shakeX, safeEye.eyeY + shakeY, safeEye.eyeZ);
    _v2.set(pose.targetX + shakeX * 0.4, pose.targetY + shakeY * 0.4, pose.targetZ);

    const posLambda = inVehicle ? 9.5 : 10.5;
    const lookLambda = inVehicle ? 13.0 : 14.0;
    if (!this.cameraInitialized) {
      this.currentEye.copy(_v1);
      this.currentTarget.copy(_v2);
      this.camera.fov = pose.fov;
      this.cameraInitialized = true;
    } else {
      this.currentEye.lerp(_v1, 1 - Math.exp(-posLambda * dt));
      this.currentTarget.lerp(_v2, 1 - Math.exp(-lookLambda * dt));
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, pose.fov, 6, dt);
    }

    this.camera.position.copy(this.currentEye);
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.currentTarget);
  }

  private updateRain3D(state: RenderWorldState, dt: number): void {
    const density = state.environment.rainDensity;
    this.rainLines.visible = density > 0.02;
    if (!this.rainLines.visible) return;

    this.rainMat.opacity = state.environment.weather === 'heavy_monsoon' ? 0.34 : 0.2;
    const cx = this.camera.position.x;
    const cy = this.camera.position.y;
    const cz = this.camera.position.z;
    const fall = (state.environment.weather === 'heavy_monsoon' ? 480 : 340) * dt;
    const windX = state.environment.rainWindX * 0.04;
    const activeCount = Math.floor(MAX_RAIN_STREAKS * Math.min(1, density));

    for (let i = 0; i < MAX_RAIN_STREAKS; i++) {
      const idx = i * 6;
      if (i >= activeCount) {
        this.rainPositions[idx + 1] = -999;
        this.rainPositions[idx + 4] = -999;
        continue;
      }
      let rx = this.rainPositions[idx];
      let ry = this.rainPositions[idx + 1] - fall;
      let rz = this.rainPositions[idx + 2];

      if (ry < 0 || Math.abs(rx - cx) > 330 || Math.abs(rz - cz) > 330) {
        rx = cx + ((((i * 197 + Math.floor(state.worldTime * 31)) % 1000) / 1000) - 0.5) * 600;
        ry = Math.max(120, cy + 160) + ((i * 53) % 120);
        rz = cz + ((((i * 353 + Math.floor(state.worldTime * 23)) % 1000) / 1000) - 0.5) * 600;
      }

      this.rainPositions[idx] = rx;
      this.rainPositions[idx + 1] = ry;
      this.rainPositions[idx + 2] = rz;
      this.rainPositions[idx + 3] = rx + windX;
      this.rainPositions[idx + 4] = ry - 18;
      this.rainPositions[idx + 5] = rz + windX * 0.3;
    }

    (this.rainLines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    try {
      this.materials.dispose();
      this.models.dispose();
      this.envRT.dispose();
      for (const g of this.disposableGeos) g.dispose();
      for (const m of this.disposableMats) m.dispose();
      this.renderer.dispose();
    } catch {
      // ignore teardown issues if WebGL context already lost
    }
  }
}
