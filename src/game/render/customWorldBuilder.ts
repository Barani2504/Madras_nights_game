import * as THREE from 'three';
import type { CsmShadowRig } from './csmShadows';
import type { NightCityLightSystem } from './nightLightPool';
import type { ModelRegistry } from './modelRegistry';
import { ALL_CUSTOM_WEAPON_ASSET_IDS } from './customAssetMapping';
import {
  evaluateCrossingStates,
  type CrossingGateState,
  type TrainSimState,
} from '../systems/trainSimulation';
import {
  CUSTOM_WORLD_PLACEMENTS,
  GAS_STATION_SERVICE_BAY,
  HINDU_TEMPLE_PRECINCT,
  ROAD_TUNNEL_ZONE,
  type CustomWorldPropPlacement,
} from '../world/madrasCustomWorld';
import { SCREENSHOT_SPOTS } from '../bench/benchmarkHarness';
import {
  ALL_RAIL_LOOP_IDS,
  RAIL_LEVEL_CROSSINGS,
  RAIL_LOOPS,
  RAIL_RIVER_VIADUCT_XS,
  RAIL_STATIONS,
  RAIL_TRESTLE_Z_MAX,
  RAIL_TRESTLE_Z_MIN,
  computeArticulatedCarPoses,
  getMarinaMrtsFactor,
  getNetworkRailElevation,
  sampleRailLoopAtDistance,
  signedShortestArcDelta,
  wrapLoopS,
  type ArticulatedCarPose,
  type RailLoopId,
} from '../world/madrasRailNetwork';
import { getBaseTerrainHeight, getGroundHeight } from '../world/terrainHeight';

export interface CustomWorldController {
  readonly rootGroup: THREE.Group;
  onAssetLoaded: (assetId: string) => void;
  updateFrame: (
    trains: readonly (TrainSimState | null | undefined)[] | TrainSimState | null | undefined,
    worldTime: number,
    nightLightStrength: number,
    alpha: number,
    focusX: number,
    focusZ: number,
    camera: THREE.Camera,
    nightLights: NightCityLightSystem,
    reducedFlashing: boolean
  ) => void;
  dispose: () => void;
}

interface CrossingRig {
  lampMatA: THREE.MeshStandardMaterial;
  lampMatB: THREE.MeshStandardMaterial;
  boomPivots: THREE.Group[];
  signSignSide: 1 | -1;
}

interface ArticulatedTrainRig {
  loopId: RailLoopId;
  cars: Array<THREE.Object3D | null>;
  headlightMat: THREE.MeshStandardMaterial;
  taillightMat: THREE.MeshStandardMaterial;
  cabinGlowMat: THREE.MeshStandardMaterial;
  fallbackBar: THREE.Object3D | null;
}

const _interpCarPoses: ArticulatedCarPose[] = [
  { x: 0, y3: 0, z: 0, yaw: 0, pitch: 0 },
  { x: 0, y3: 0, z: 0, yaw: 0, pitch: 0 },
  { x: 0, y3: 0, z: 0, yaw: 0, pitch: 0 },
  { x: 0, y3: 0, z: 0, yaw: 0, pitch: 0 },
];
const _activeTrainsScratch: TrainSimState[] = [];
const _gateStatesScratch: CrossingGateState[] = [];
const _catenarySample = {
  x: 0,
  y3: 0,
  z: 0,
  tx: 0,
  tz: 1,
  yaw: 0,
  pitch: 0,
  curvature: 0,
  isCurve: false,
};

const _validationBox = new THREE.Box3();
const _validationSize = new THREE.Vector3();
const _nearPlaneBox = new THREE.Box3();
const BENCH_CAMERA_NEAR_RADIUS = 3.0; // Camera near (2.0 wu) + 1.0 wu safety clearance

export interface PlacementValidationResult {
  valid: boolean;
  reason?: string;
}

/**
 * Validates a placed custom GLB object's world-space AABB before adding it to the scene:
 *  - Rejects NaN/Inf bounds
 *  - Flags & excludes meshes exceeding the declared footprint by > 2x
 *  - Flags & excludes meshes intersecting the camera near plane at any ?bench=1&shot=1 spot
 */
export function validatePlacedCustomObject(
  obj: THREE.Object3D,
  placement: CustomWorldPropPlacement,
  manifestDimsMeters?: { width: number; height: number; length: number }
): PlacementValidationResult {
  obj.updateMatrixWorld(true);
  _validationBox.setFromObject(obj);
  if (_validationBox.isEmpty()) {
    return { valid: true };
  }
  const mn = _validationBox.min;
  const mx = _validationBox.max;
  if (
    !Number.isFinite(mn.x) || !Number.isFinite(mn.y) || !Number.isFinite(mn.z) ||
    !Number.isFinite(mx.x) || !Number.isFinite(mx.y) || !Number.isFinite(mx.z)
  ) {
    return { valid: false, reason: 'non-finite world-space bounding box' };
  }

  _validationBox.getSize(_validationSize);
  const scaleXZMax = Math.max(Math.abs(placement.scaleX), Math.abs(placement.scaleZ), 0.001);
  if (placement.colliderW && placement.colliderH) {
    const expW = Math.max(placement.colliderW, placement.colliderH);
    const actualMaxXZ = Math.max(_validationSize.x, _validationSize.z);
    if (actualMaxXZ > expW * 2.0) {
      return {
        valid: false,
        reason: `world AABB XZ ${actualMaxXZ.toFixed(1)} wu exceeds 2x declared collider footprint (${expW.toFixed(1)} wu)`,
      };
    }
  } else if (manifestDimsMeters) {
    const expW = Math.max(manifestDimsMeters.width, manifestDimsMeters.length) * 13.5 * scaleXZMax;
    const actualMaxXZ = Math.max(_validationSize.x, _validationSize.z);
    if (expW > 1 && actualMaxXZ > expW * 2.0) {
      return {
        valid: false,
        reason: `world AABB XZ ${actualMaxXZ.toFixed(1)} wu exceeds 2x manifest footprint (${expW.toFixed(1)} wu)`,
      };
    }
  }

  // Check intersection with camera near-plane volume at every deterministic benchmark spot
  for (let i = 0; i < SCREENSHOT_SPOTS.length; i++) {
    const pose = SCREENSHOT_SPOTS[i].pose;
    _nearPlaneBox.min.set(
      pose.eyeX - BENCH_CAMERA_NEAR_RADIUS,
      pose.eyeY - BENCH_CAMERA_NEAR_RADIUS,
      pose.eyeZ - BENCH_CAMERA_NEAR_RADIUS
    );
    _nearPlaneBox.max.set(
      pose.eyeX + BENCH_CAMERA_NEAR_RADIUS,
      pose.eyeY + BENCH_CAMERA_NEAR_RADIUS,
      pose.eyeZ + BENCH_CAMERA_NEAR_RADIUS
    );
    if (_validationBox.intersectsBox(_nearPlaneBox)) {
      return {
        valid: false,
        reason: `world AABB intersects bench camera near plane at spot "${SCREENSHOT_SPOTS[i].id}"`,
      };
    }
  }

  return { valid: true };
}

/**
 * Builds and manages all custom 3D `.glb` world architecture, the twin-loop Madras Suburban
 * Railway Network, 4 Cooum River steel viaducts, 6 raised suburban stations, OHE catenary wires,
 * animated boom-gate level crossings, and dual articulated 4-car electric trains (`loco + 3 coaches`).
 */
export function createCustomWorldController(
  scene: THREE.Scene,
  modelRegistry: ModelRegistry,
  csmRig: CsmShadowRig,
  castShadow: boolean,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T
): CustomWorldController {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'madras_custom_world';
  scene.add(rootGroup);

  const mountedPlacements = new Set<string>();
  const mountedWeapons = new Set<string>();
  let mountedTracks = false;

  const trainRigs: Record<RailLoopId, ArticulatedTrainRig> = {
    east_express: {
      loopId: 'east_express',
      cars: [null, null, null, null],
      headlightMat: trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xfff4d4,
          emissive: 0xffe49c,
          emissiveIntensity: 2.3,
        })
      ),
      taillightMat: trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xff2233,
          emissive: 0xff1122,
          emissiveIntensity: 1.5,
        })
      ),
      cabinGlowMat: trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xfde68a,
          emissive: 0xfbbf24,
          emissiveIntensity: 0.7,
        })
      ),
      fallbackBar: null,
    },
    west_suburban: {
      loopId: 'west_suburban',
      cars: [null, null, null, null],
      headlightMat: trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xfff4d4,
          emissive: 0xffe49c,
          emissiveIntensity: 2.3,
        })
      ),
      taillightMat: trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xff2233,
          emissive: 0xff1122,
          emissiveIntensity: 1.5,
        })
      ),
      cabinGlowMat: trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xfde68a,
          emissive: 0xfbbf24,
          emissiveIntensity: 0.7,
        })
      ),
      fallbackBar: null,
    },
  };

  const crossingRigs: CrossingRig[] = [];
  const stationLampMats: THREE.MeshStandardMaterial[] = [];
  const tunnelLampMats: THREE.MeshStandardMaterial[] = [];
  let gasBayRingMesh: THREE.Mesh | null = null;
  let gasBayRingMat: THREE.MeshBasicMaterial | null = null;

  // ---------------------------------------------------------------------------
  // 1. Static Railway Network Infrastructure: 4 Cooum Viaducts, 6 Stations,
  //    OHE Catenary Masts + Contact Wires, Animated Level Crossing Boom Gates
  // ---------------------------------------------------------------------------

  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x3b444d, roughness: 0.56, metalness: 0.72 })
  );
  const darkSteelMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x2a333b, roughness: 0.5, metalness: 0.78 })
  );
  const sleeperBallastMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x4b4640, roughness: 0.92, metalness: 0.08 })
  );
  const pierMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x625a51, roughness: 0.88, metalness: 0.08 })
  );
  const crossingPoleMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xd8dce0, roughness: 0.42, metalness: 0.55 })
  );
  const crossingStripeRedMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xc92a2a, roughness: 0.48, metalness: 0.25 })
  );
  const crossingStripeWhiteMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.45, metalness: 0.12 })
  );
  const catenaryWireMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0x5c6873, transparent: true, opacity: 0.72 })
  );

  // Geometry ribbon builder helper: right = (-tz, 0, tx), so top quad (A,B,C,D) has exact +Y normal
  const pushRibbonQuad = (
    pos: number[],
    idx: number[],
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    dx: number, dy: number, dz: number
  ): void => {
    const base = pos.length / 3;
    pos.push(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  const buildSweptBoxStrip = (
    samples: Array<{ x: number; y: number; z: number; rx: number; rz: number }>,
    halfWidth: number,
    yTopOffset: number,
    yBotOffset: number,
    centerOffset: number
  ): THREE.BufferGeometry => {
    const pos: number[] = [];
    const idx: number[] = [];
    const lOff = centerOffset - halfWidth;
    const rOff = centerOffset + halfWidth;
    for (let i = 0; i < samples.length - 1; i++) {
      const a = samples[i];
      const b = samples[i + 1];
      const alx = a.x + a.rx * lOff, alz = a.z + a.rz * lOff;
      const arx = a.x + a.rx * rOff, arz = a.z + a.rz * rOff;
      const blx = b.x + b.rx * lOff, blz = b.z + b.rz * lOff;
      const brx = b.x + b.rx * rOff, brz = b.z + b.rz * rOff;
      const ayT = a.y + yTopOffset, ayB = a.y + yBotOffset;
      const byT = b.y + yTopOffset, byB = b.y + yBotOffset;
      // Top
      pushRibbonQuad(pos, idx, alx, ayT, alz, arx, ayT, arz, brx, byT, brz, blx, byT, blz);
      // Bottom soffit
      pushRibbonQuad(pos, idx, arx, ayB, arz, alx, ayB, alz, blx, byB, blz, brx, byB, brz);
      // Left wall (-R)
      pushRibbonQuad(pos, idx, alx, ayB, alz, alx, ayT, alz, blx, byT, blz, blx, byB, blz);
      // Right wall (+R)
      pushRibbonQuad(pos, idx, arx, ayT, arz, arx, ayB, arz, brx, byB, brz, brx, byT, brz);
    }
    const geo = trackGeo(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  };

  // 1a. Four Cooum River Steel Rail Viaducts (`2300`, `9066`, `9140`, `15820`) — Continuous swept deck + Warren trusses
  const railPierGeo = trackGeo(new THREE.BoxGeometry(44, 78, 22));
  const railPierCapGeo = trackGeo(new THREE.BoxGeometry(66, 8, 28));
  const trussChordGeo = trackGeo(new THREE.BoxGeometry(4.5, 4.5, 860));
  const trussPillarGeo = trackGeo(new THREE.BoxGeometry(4.5, 42, 4.5));
  const trussDiagGeo = trackGeo(new THREE.BoxGeometry(3.2, 56, 3.2));

  for (const span of RAIL_RIVER_VIADUCT_XS) {
    const trestleGroup = new THREE.Group();
    trestleGroup.name = `viaduct_${span.id}`;
    const approachPts: Array<{ x: number; y: number; z: number; rx: number; rz: number }> = [];
    const steelSpanPts: Array<{ x: number; y: number; z: number; rx: number; rz: number }> = [];
    const fullPts: Array<{ x: number; y: number; z: number; rx: number; rz: number }> = [];

    for (let z = span.zMin; z <= span.zMax; z += 48) {
      const h = getNetworkRailElevation(span.x, z);
      const pt = { x: span.x, y: h, z, rx: -1, rz: 0 };
      fullPts.push(pt);
      if (z >= 5790 && z <= 6730) {
        steelSpanPts.push(pt);
      } else {
        approachPts.push(pt);
      }
    }
    if (fullPts.length > 1) {
      // Smooth continuous ballast-bed viaduct deck + concrete side curbs spanning the entire approach & river
      const deckMesh = new THREE.Mesh(buildSweptBoxStrip(fullPts, 32, -0.35, -7.8, 0), sleeperBallastMat);
      deckMesh.castShadow = castShadow;
      deckMesh.receiveShadow = true;
      trestleGroup.add(deckMesh);

      for (const side of [-1, 1]) {
        const curbMesh = new THREE.Mesh(buildSweptBoxStrip(fullPts, 2.4, 3.6, -2.5, side * 31.2), pierMat);
        curbMesh.receiveShadow = true;
        trestleGroup.add(curbMesh);
      }
    }
    if (steelSpanPts.length > 1) {
      for (const side of [-1, 1]) {
        const girderMesh = new THREE.Mesh(buildSweptBoxStrip(steelSpanPts, 2.8, 1.5, -10.2, side * 29.5), steelMat);
        girderMesh.castShadow = castShadow;
        girderMesh.receiveShadow = true;
        trestleGroup.add(girderMesh);
      }
    }
    void approachPts;

    for (let pz = 5880; pz <= 6640; pz += 190) {
      const deckH = getNetworkRailElevation(span.x, pz);
      const cap = new THREE.Mesh(railPierCapGeo, pierMat);
      cap.position.set(span.x, deckH - 9.8, pz);
      cap.castShadow = castShadow;
      cap.receiveShadow = true;
      trestleGroup.add(cap);

      const pier = new THREE.Mesh(railPierGeo, pierMat);
      pier.position.set(span.x, deckH - 50, pz);
      pier.castShadow = castShadow;
      pier.receiveShadow = true;
      trestleGroup.add(pier);
    }
    // Overhead steel Warren through-truss framing with diagonal web members over the main Cooum channel
    if (span.x !== 9066) {
      const spanCenterZ = 6260;
      const trussX = span.x === 9140 ? 9103 : span.x;
      const halfSpanW = span.x === 9140 ? 64 : 30;
      const trussBaseY = getNetworkRailElevation(span.x, spanCenterZ);
      for (const side of [-1, 1]) {
        const topChord = new THREE.Mesh(trussChordGeo, darkSteelMat);
        topChord.position.set(trussX + side * halfSpanW, trussBaseY + 46, spanCenterZ);
        trestleGroup.add(topChord);
        let bayIdx = 0;
        for (let tz = spanCenterZ - 380; tz <= spanCenterZ + 380; tz += 152) {
          const post = new THREE.Mesh(trussPillarGeo, darkSteelMat);
          post.position.set(trussX + side * halfSpanW, trussBaseY + 23, tz);
          trestleGroup.add(post);
          if (tz + 152 <= spanCenterZ + 380) {
            const diag = new THREE.Mesh(trussDiagGeo, darkSteelMat);
            diag.position.set(trussX + side * halfSpanW, trussBaseY + 23, tz + 76);
            diag.rotation.x = bayIdx % 2 === 0 ? 1.12 : -1.12;
            trestleGroup.add(diag);
            bayIdx++;
          }
        }
      }
      const braceGeo = trackGeo(new THREE.BoxGeometry(halfSpanW * 2 + 4, 3.8, 3.8));
      for (let tz = spanCenterZ - 380; tz <= spanCenterZ + 380; tz += 152) {
        const brace = new THREE.Mesh(braceGeo, darkSteelMat);
        brace.position.set(trussX, trussBaseY + 48, tz);
        trestleGroup.add(brace);
      }
    }
    rootGroup.add(trestleGroup);
  }

  // 1a-ii. Continuous Curved Concrete Marina Beach & Harbour Row MRTS Viaduct + Straddling Portal-Bents
  const mrtsGroup = new THREE.Group();
  mrtsGroup.name = 'marina_mrts_elevated_viaduct';
  const mrtsPierColGeo = trackGeo(new THREE.BoxGeometry(14, 1, 14));
  const mrtsCrossheadGeo = trackGeo(new THREE.BoxGeometry(156, 10, 16));
  const mrtsLoopLen = RAIL_LOOPS.east_express.totalLength;
  const mrtsFineStep = 36;
  const mrtsSampleCount = Math.ceil(mrtsLoopLen / mrtsFineStep);
  const mrtsActiveRuns: Array<Array<{ x: number; y: number; z: number; rx: number; rz: number; yaw: number; factor: number }>> = [];
  let currentMrtsRun: Array<{ x: number; y: number; z: number; rx: number; rz: number; yaw: number; factor: number }> | null = null;
  const _mrtsScratch = { ..._catenarySample };

  for (let i = 0; i <= mrtsSampleCount; i++) {
    const s = Math.min(mrtsLoopLen, i * mrtsFineStep);
    const pt = sampleRailLoopAtDistance('east_express', s, _mrtsScratch);
    const mrtsFactor = getMarinaMrtsFactor(pt.x, pt.z);
    const terrainY = getBaseTerrainHeight(pt.x, pt.z);
    const elevated = mrtsFactor > 0.04 && pt.y3 > terrainY + 5.5;
    if (elevated) {
      if (!currentMrtsRun) {
        currentMrtsRun = [];
        mrtsActiveRuns.push(currentMrtsRun);
      }
      currentMrtsRun.push({
        x: pt.x,
        y: pt.y3,
        z: pt.z,
        rx: -pt.tz,
        rz: pt.tx,
        yaw: pt.yaw,
        factor: mrtsFactor,
      });
    } else {
      currentMrtsRun = null;
    }
  }

  for (const run of mrtsActiveRuns) {
    if (run.length < 2) continue;
    // Continuous curved concrete box-girder spine + wider upper tray deck + twin swept parapet walls
    const deckTray = new THREE.Mesh(buildSweptBoxStrip(run, 34, -0.35, -5.6, 0), pierMat);
    deckTray.castShadow = castShadow;
    deckTray.receiveShadow = true;
    mrtsGroup.add(deckTray);

    const boxSoffit = new THREE.Mesh(buildSweptBoxStrip(run, 21, -5.4, -13.5, 0), sleeperBallastMat);
    boxSoffit.castShadow = castShadow;
    boxSoffit.receiveShadow = true;
    mrtsGroup.add(boxSoffit);

    for (const side of [-1, 1]) {
      const parapet = new THREE.Mesh(buildSweptBoxStrip(run, 2.4, 5.2, -0.6, side * 31.8), pierMat);
      parapet.receiveShadow = true;
      mrtsGroup.add(parapet);
    }

    // Place straddling concrete portal-bents every ~432 wu along elevated corridor (smoothly rotated on curves!)
    const bentStride = 12;
    for (let i = 6; i < run.length - 4; i += bentStride) {
      const pt = run[i];
      if (pt.factor <= 0.36) continue;
      const portalGrp = new THREE.Group();
      portalGrp.position.set(pt.x, 0, pt.z);
      portalGrp.rotation.y = pt.yaw;

      const crosshead = new THREE.Mesh(mrtsCrossheadGeo, pierMat);
      crosshead.position.set(0, pt.y - 16.5, 0);
      crosshead.castShadow = castShadow;
      crosshead.receiveShadow = true;
      portalGrp.add(crosshead);

      const cosY = Math.cos(pt.yaw);
      const sinY = Math.sin(pt.yaw);
      for (const side of [-1, 1]) {
        const legX = pt.x + cosY * side * 72;
        const legZ = pt.z - sinY * side * 72;
        const legGroundY = getGroundHeight(legX, legZ) - 6;
        const colH = Math.max(12, pt.y - 14 - legGroundY);
        const col = new THREE.Mesh(mrtsPierColGeo, pierMat);
        col.scale.set(1, colH, 1);
        col.position.set(side * 72, legGroundY + colH * 0.5, 0);
        col.castShadow = castShadow;
        col.receiveShadow = true;
        portalGrp.add(col);
      }
      portalGrp.updateMatrixWorld(true);
      portalGrp.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          o.matrixAutoUpdate = false;
          o.updateMatrix();
        }
      });
      mrtsGroup.add(portalGrp);
    }
  }
  rootGroup.add(mrtsGroup);

  // 1b. Suburban & Elevated MRTS Railway Stations with Platforms, Tactile Strip, Canopy & Lighting
  const platformConcreteMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x867e72, roughness: 0.88, metalness: 0.06 })
  );
  const tactileYellowMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.65, metalness: 0.08 })
  );
  const canopyRoofMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.45, metalness: 0.55 })
  );
  const canopyColMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.42, metalness: 0.7 })
  );
  const stationBoardMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x0f3b72, roughness: 0.35, metalness: 0.25 })
  );

  for (const st of RAIL_STATIONS) {
    const isEW = st.platformYaw !== 0;
    const lenAlongTrack = isEW ? st.platformW : st.platformL;
    const widthAcrossTrack = isEW ? st.platformL : st.platformW;
    const gy = getGroundHeight(st.platformX, st.platformZ);
    const stElev = st.isElevatedMrts
      ? getNetworkRailElevation(st.trackX, st.trackZ) - 5.5
      : gy;

    const stGroup = new THREE.Group();
    stGroup.name = `station_${st.id}`;
    stGroup.position.set(st.platformX, stElev, st.platformZ);
    stGroup.rotation.y = st.platformYaw;

    const slabGeo = trackGeo(new THREE.BoxGeometry(widthAcrossTrack, 9.5, lenAlongTrack));
    const slab = new THREE.Mesh(slabGeo, platformConcreteMat);
    slab.position.set(0, 4.75, 0);
    slab.castShadow = castShadow;
    slab.receiveShadow = true;
    stGroup.add(slab);

    if (st.isElevatedMrts && stElev > gy + 12) {
      // Concrete concourse stilts + enclosed pedestrian stair tower down to street level
      const dropH = stElev - gy + 8;
      const stiltGeo = trackGeo(new THREE.BoxGeometry(22, dropH, 22));
      for (const zOff of [-lenAlongTrack * 0.32, 0, lenAlongTrack * 0.32]) {
        const stilt = new THREE.Mesh(stiltGeo, pierMat);
        stilt.position.set(0, -dropH * 0.5 + 2, zOff);
        stilt.castShadow = castShadow;
        stilt.receiveShadow = true;
        stGroup.add(stilt);
      }
      const stairCoreGeo = trackGeo(new THREE.BoxGeometry(36, dropH + 14, 58));
      const stairCore = new THREE.Mesh(stairCoreGeo, platformConcreteMat);
      stairCore.position.set(-widthAcrossTrack * 0.25, -dropH * 0.5 + 6, 0);
      stairCore.castShadow = castShadow;
      stairCore.receiveShadow = true;
      stGroup.add(stairCore);
    }

    // Yellow safety tactile strip facing the track edge
    const edgeSign = st.platformX < st.trackX || st.platformZ < st.trackZ ? 1 : -1;
    const tactileGeo = trackGeo(new THREE.BoxGeometry(4.5, 0.7, lenAlongTrack - 10));
    const tactile = new THREE.Mesh(tactileGeo, tactileYellowMat);
    tactile.position.set(edgeSign * (widthAcrossTrack * 0.5 - 4.2), 9.65, 0);
    stGroup.add(tactile);

    // Corrugated steel passenger shelter canopy + support columns
    const canopyL = lenAlongTrack * 0.62;
    const canopyW = Math.min(72, widthAcrossTrack * 0.64);
    const roofGeo = trackGeo(new THREE.BoxGeometry(canopyW, 2.8, canopyL));
    const roof = new THREE.Mesh(roofGeo, canopyRoofMat);
    roof.position.set(0, 44, 0);
    roof.castShadow = castShadow;
    roof.receiveShadow = true;
    stGroup.add(roof);

    const colGeo = trackGeo(new THREE.CylinderGeometry(1.8, 2.0, 35, 8));
    for (let zOff = -canopyL * 0.36; zOff <= canopyL * 0.36 + 1; zOff += canopyL * 0.36) {
      const col = new THREE.Mesh(colGeo, canopyColMat);
      col.position.set(0, 26.5, zOff);
      col.castShadow = castShadow;
      stGroup.add(col);
    }

    // Blue Madras Suburban Railways nameboard at both platform ends + under-canopy amber light
    const signGeo = trackGeo(new THREE.BoxGeometry(4, 10, 42));
    for (const sEnd of [-1, 1]) {
      const sign = new THREE.Mesh(signGeo, stationBoardMat);
      sign.position.set(0, 32, sEnd * (lenAlongTrack * 0.42));
      stGroup.add(sign);
    }

    const lampMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffefc2,
        emissive: 0xffb347,
        emissiveIntensity: 1.2,
        roughness: 0.25,
      })
    );
    stationLampMats.push(lampMat);
    const stLampGeo = trackGeo(new THREE.BoxGeometry(8, 1.8, 14));
    for (const zOff of [-canopyL * 0.25, 0, canopyL * 0.25]) {
      const stLamp = new THREE.Mesh(stLampGeo, lampMat);
      stLamp.position.set(0, 41.8, zOff);
      stGroup.add(stLamp);
    }

    rootGroup.add(stGroup);
  }

  // 1c. Animated Boom-Gate Level Crossings at Every Surface Road-Rail Intersection
  const postGeo = trackGeo(new THREE.CylinderGeometry(1.8, 2.2, 34, 8));
  const beaconGeo = trackGeo(new THREE.SphereGeometry(2.6, 10, 8));

  for (let ci = 0; ci < RAIL_LEVEL_CROSSINGS.length; ci++) {
    const c = RAIL_LEVEL_CROSSINGS[ci];
    const lampMatA = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3b0b0e,
        emissive: 0xff1e2d,
        emissiveIntensity: 0.1,
        roughness: 0.25,
      })
    );
    const lampMatB = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3b0b0e,
        emissive: 0xff1e2d,
        emissiveIntensity: 0.1,
        roughness: 0.25,
      })
    );

    const isHorizRoad = c.roadOrientation === 'h';
    const boomLen = Math.max(46, c.gateSpanHalfWidth * 0.92);
    const segLen = boomLen / 5;
    const segGeo = trackGeo(new THREE.BoxGeometry(segLen, 1.7, 1.9));
    const rig: CrossingRig = {
      lampMatA,
      lampMatB,
      boomPivots: [],
      signSignSide: 1,
    };

    for (const side of [-1, 1] as const) {
      // Place gate stanchions on opposite corners bordering road & track
      const gx = isHorizRoad ? c.x + side * c.gateSideOffset : c.x + side * c.gateSpanHalfWidth;
      const gz = isHorizRoad ? c.z + side * c.gateSpanHalfWidth : c.z + side * c.gateSideOffset;
      const gy = getGroundHeight(gx, gz);

      const stanchionGroup = new THREE.Group();
      stanchionGroup.position.set(gx, gy, gz);
      // Orient boomPivot's -X arm across the roadway (local +Y swings toward local -X when closed)
      stanchionGroup.rotation.y = isHorizRoad
        ? side < 0
          ? Math.PI * 0.5
          : -Math.PI * 0.5
        : side < 0
          ? Math.PI
          : 0;

      const post = new THREE.Mesh(postGeo, crossingPoleMat);
      post.position.set(0, 17, 0);
      post.castShadow = castShadow;
      stanchionGroup.add(post);

      const lampA = new THREE.Mesh(beaconGeo, lampMatA);
      lampA.position.set(-2.5, 34, 0);
      const lampB = new THREE.Mesh(beaconGeo, lampMatB);
      lampB.position.set(2.5, 34, 0);
      stanchionGroup.add(lampA, lampB);

      // Pivoting striped boom barrier: rotation.z = 0 (open, vertical upright ~+Y) -> +PI*0.47 (closed, flat across road)
      const boomPivot = new THREE.Group();
      boomPivot.position.set(0, 21, 0);
      for (let sIdx = 0; sIdx < 5; sIdx++) {
        const piece = new THREE.Mesh(
          segGeo,
          sIdx % 2 === 0 ? crossingStripeRedMat : crossingStripeWhiteMat
        );
        // Built along +Y upright, rotated downward by -PI/2 around Z when closed!
        piece.position.set(0, 6 + sIdx * segLen + segLen * 0.5, 0);
        piece.rotation.z = Math.PI * 0.5;
        piece.castShadow = castShadow;
        boomPivot.add(piece);
      }
      stanchionGroup.add(boomPivot);
      rig.boomPivots.push(boomPivot);
      rootGroup.add(stanchionGroup);
    }

    crossingRigs.push(rig);
  }

  // 1d. OHE Catenary Portal Masts & Overhead Contact Wires across both loops
  const oheMastGeo = trackGeo(new THREE.BoxGeometry(2.6, 82, 2.6));
  const oheArmGeo = trackGeo(new THREE.BoxGeometry(26, 2.0, 2.0));
  const oheWirePts: number[] = [];

  for (const loopId of ALL_RAIL_LOOP_IDS) {
    const len = RAIL_LOOPS[loopId].totalLength;
    const step = 420;
    const count = Math.floor(len / step);
    for (let i = 0; i < count; i++) {
      const s0 = i * step;
      const s1 = ((i + 1) % count) * step;
      const p0 = sampleRailLoopAtDistance(loopId, s0, { ..._catenarySample });
      const p1 = sampleRailLoopAtDistance(loopId, s1, { ..._catenarySample });
      const y0 = p0.y3 + 70.5;
      const y1 = p1.y3 + 70.5;
      oheWirePts.push(p0.x, y0, p0.z, p1.x, y1, p1.z);

      // Mount catenary mast every ~840 wu (avoiding level crossings & double inner Cooum bridge duplicate)
      if (i % 2 === 0) {
        const nearRiver = p0.z > RAIL_TRESTLE_Z_MIN + 150 && p0.z < RAIL_TRESTLE_Z_MAX - 150;
        let nearCrossing = false;
        for (let ci = 0; ci < RAIL_LEVEL_CROSSINGS.length; ci++) {
          const cx = RAIL_LEVEL_CROSSINGS[ci];
          if (Math.hypot(p0.x - cx.x, p0.z - cx.z) < 175) {
            nearCrossing = true;
            break;
          }
        }
        if (nearCrossing) continue;
        const isElevated = nearRiver || getMarinaMrtsFactor(p0.x, p0.z) > 0.05;
        const sideSign = loopId === 'west_suburban' ? -1 : 1;
        const sideX = Math.cos(p0.yaw) * sideSign;
        const sideZ = -Math.sin(p0.yaw) * sideSign;
        const mx = p0.x + sideX * 30;
        const mz = p0.z + sideZ * 30;
        const my = isElevated ? p0.y3 - 2 : getGroundHeight(mx, mz);

        const mast = new THREE.Mesh(oheMastGeo, canopyColMat);
        mast.position.set(mx, my + 41, mz);
        mast.rotation.y = p0.yaw;
        mast.matrixAutoUpdate = false;
        mast.updateMatrix();
        rootGroup.add(mast);

        const arm = new THREE.Mesh(oheArmGeo, canopyColMat);
        arm.position.set(p0.x + sideX * 16, p0.y3 + 72.5, p0.z + sideZ * 16);
        arm.rotation.y = p0.yaw;
        arm.matrixAutoUpdate = false;
        arm.updateMatrix();
        rootGroup.add(arm);
      }
    }
  }
  if (oheWirePts.length > 0) {
    const wireGeo = trackGeo(new THREE.BufferGeometry());
    wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(oheWirePts, 3));
    const wireLines = new THREE.LineSegments(wireGeo, catenaryWireMat);
    rootGroup.add(wireLines);
  }

  // Kilpauk / Chintadripet Dual-Bore Road Tunnel Overhead Sodium Lights
  const tunnelLampGeo = trackGeo(new THREE.BoxGeometry(14, 2.2, 10));
  for (
    let tz = ROAD_TUNNEL_ZONE.centerY - 360;
    tz <= ROAD_TUNNEL_ZONE.centerY + 360;
    tz += 180
  ) {
    for (const laneOffsetX of [-67.5, 67.5]) {
      const sodiumMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffe4aa,
          emissive: 0xff9f38,
          emissiveIntensity: 1.5,
          roughness: 0.2,
        })
      );
      tunnelLampMats.push(sodiumMat);
      const bulb = new THREE.Mesh(tunnelLampGeo, sodiumMat);
      bulb.position.set(
        ROAD_TUNNEL_ZONE.centerX + laneOffsetX,
        getGroundHeight(ROAD_TUNNEL_ZONE.centerX + laneOffsetX, tz) + 74,
        tz
      );
      rootGroup.add(bulb);
    }
  }

  // Kapaleeshwarar Hindu Temple Paved Sandstone Apron Courtyard
  const templePlinthGeo = trackGeo(new THREE.BoxGeometry(430, 3.2, 430));
  const templePlinthMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xb79973, roughness: 0.88, metalness: 0.04 })
  );
  const templePlinth = new THREE.Mesh(templePlinthGeo, templePlinthMat);
  templePlinth.position.set(
    HINDU_TEMPLE_PRECINCT.x,
    getGroundHeight(HINDU_TEMPLE_PRECINCT.x, HINDU_TEMPLE_PRECINCT.y) - 0.2,
    HINDU_TEMPLE_PRECINCT.y
  );
  templePlinth.receiveShadow = true;
  rootGroup.add(templePlinth);

  // Anna Salai Gas Station Auto-Repair Service Ring
  const ringGeo = trackGeo(new THREE.RingGeometry(0.86, 1.0, 36));
  ringGeo.rotateX(-Math.PI / 2);
  gasBayRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  gasBayRingMesh = new THREE.Mesh(ringGeo, gasBayRingMat);
  gasBayRingMesh.position.set(
    GAS_STATION_SERVICE_BAY.x,
    getGroundHeight(GAS_STATION_SERVICE_BAY.x, GAS_STATION_SERVICE_BAY.y) + 1.1,
    GAS_STATION_SERVICE_BAY.y
  );
  gasBayRingMesh.scale.set(
    GAS_STATION_SERVICE_BAY.radius * 0.72,
    1,
    GAS_STATION_SERVICE_BAY.radius * 0.72
  );
  rootGroup.add(gasBayRingMesh);

  // Illuminated Madras Armory Weapon Showcase Table beside Anna Salai Gas Station
  const rackTableGeo = trackGeo(new THREE.BoxGeometry(195, 11, 24));
  const rackTableMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x2c343d, roughness: 0.6, metalness: 0.55 })
  );
  const armoryOriginX = 7250;
  const armoryOriginZ = 9185;
  const armoryY = getGroundHeight(armoryOriginX, armoryOriginZ);
  const armoryTable = new THREE.Mesh(rackTableGeo, rackTableMat);
  armoryTable.position.set(armoryOriginX, armoryY + 5.5, armoryOriginZ);
  armoryTable.castShadow = castShadow;
  armoryTable.receiveShadow = true;
  rootGroup.add(armoryTable);

  // ---------------------------------------------------------------------------
  // 2. Dynamic Asset Mounting Callbacks (called as custom_manifest.json streams)
  // ---------------------------------------------------------------------------

  const mountWeaponOnArmoryRack = (assetId: string): void => {
    const idx = ALL_CUSTOM_WEAPON_ASSET_IDS.indexOf(
      assetId as (typeof ALL_CUSTOM_WEAPON_ASSET_IDS)[number]
    );
    if (idx < 0 || mountedWeapons.has(assetId)) return;
    const obj = modelRegistry.instantiateStaticObject(assetId, {
      keepNativeAxis: true,
      castShadow,
      receiveShadow: true,
    });
    if (!obj) return;
    mountedWeapons.add(assetId);
    const row = Math.floor(idx / 9);
    const col = idx % 9;
    const wx = armoryOriginX - 82 + col * 20.5;
    const wz = armoryOriginZ - 4 + row * 9;
    obj.position.set(wx, armoryY + 12.2, wz);
    obj.rotation.set(0.25, Math.PI * 0.5, 0);
    obj.scale.multiplyScalar(1.15);
    csmRig.setupObjectMaterials(obj);
    rootGroup.add(obj);
  };

  const mountTracksCorridor = (): void => {
    if (mountedTracks) return;
    if (!modelRegistry.hasLoaded('env_train_track')) return;
    mountedTracks = true;

    const widthScale = 1.38;
    const heightScale = 1.25;
    const glbSegLenWu = 30.0 * 13.5; // env_train_track is authored 30.0m long = 405 wu @ 13.5 wu/m
    const xMeterToWu = 13.5 * widthScale; // 18.63 wu/m
    const yMeterToWu = 13.5 * heightScale; // 16.875 wu/m

    // Extract real PBR materials directly from env_train_track so curved arcs match straightaways seamlessly
    let ballastMat: THREE.Material = sleeperBallastMat;
    let sleeperMat: THREE.Material = pierMat;
    let railMat: THREE.Material = steelMat;
    let fastenerMat: THREE.Material = darkSteelMat;
    const sampleSeg = modelRegistry.instantiateStaticObject('env_train_track', {
      keepNativeAxis: true,
    });
    if (sampleSeg) {
      sampleSeg.traverse((obj) => {
        if (!(obj as THREE.Mesh).isMesh) return;
        const m = (obj as THREE.Mesh).material;
        const mats = Array.isArray(m) ? m : [m];
        for (const mat of mats) {
          const n = (mat?.name || '').toLowerCase();
          if (n.includes('ballast')) ballastMat = mat;
          else if (n.includes('sleeper')) sleeperMat = mat;
          else if (n.includes('rail')) railMat = mat;
          else if (n.includes('pandrol') || n.includes('fastener')) fastenerMat = mat;
        }
      });
    }

    const sleeperMatrices: THREE.Matrix4[] = [];
    const fastenerMatrices: THREE.Matrix4[] = [];
    const _dummyMat = new THREE.Matrix4();
    const _dummyQuat = new THREE.Quaternion();
    const _dummyEuler = new THREE.Euler(0, 0, 0, 'YXZ');
    const _dummyPos = new THREE.Vector3();
    const _dummyScale = new THREE.Vector3(1, 1, 1);
    const _arcScratch = { ..._catenarySample };

    const railHalfGaugeWu = 0.855 * xMeterToWu; // ~15.93 wu matching env_train_track top rails
    const ballastTopHalfW = 1.38 * xMeterToWu;
    const ballastBotHalfW = 1.82 * xMeterToWu;
    const ballastTopY = 0.22 * yMeterToWu + 0.15;
    const ballastBotY = 0.05;
    const railTopY = 0.493 * yMeterToWu + 0.15;
    const railBotY = 0.325 * yMeterToWu + 0.15;
    const railHalfW = 0.056 * xMeterToWu; // crisp railhead profile

    const curvedGroup = new THREE.Group();
    curvedGroup.name = 'curved_modular_rail_tracks';

    for (const loopId of ALL_RAIL_LOOP_IDS) {
      const segs = RAIL_LOOPS[loopId].segments;
      for (let si = 0; si < segs.length; si++) {
        const seg = segs[si];

        if (seg.kind === 'straight') {
          // Fit straight env_train_track GLB modules EXACTLY between curve tangent points (zero overhang!)
          const count = Math.max(1, Math.round(seg.length / 392));
          const subLen = seg.length / count;
          const zScale = (subLen / glbSegLenWu) * 1.006;
          for (let i = 0; i < count; i++) {
            const sMid = seg.sStart + (i + 0.5) * subLen;
            const pt = sampleRailLoopAtDistance(loopId, sMid, _arcScratch);
            const segObj = modelRegistry.instantiateStaticObject('env_train_track', {
              keepNativeAxis: true,
              castShadow: false,
              receiveShadow: true,
            });
            if (!segObj) break;
            segObj.position.set(pt.x, pt.y3 + 0.15, pt.z);
            segObj.rotation.order = 'YXZ';
            segObj.rotation.set(-pt.pitch, pt.yaw, 0);
            segObj.scale.set(
              segObj.scale.x * widthScale,
              segObj.scale.y * heightScale,
              segObj.scale.z * zScale
            );
            segObj.updateMatrixWorld(true);
            segObj.traverse((o) => {
              if ((o as THREE.Mesh).isMesh) {
                o.matrixAutoUpdate = false;
                o.updateMatrix();
              }
            });
            csmRig.setupObjectMaterials(segObj);
            rootGroup.add(segObj);
          }
        } else {
          // True C1 continuous curved track arc: smooth trapezoidal ballast prism + twin curved steel rails + radial sleepers!
          const arcSteps = Math.max(12, Math.ceil(seg.length / 22));
          const ballastPos: number[] = [];
          const ballastIdx: number[] = [];
          const railPos: number[] = [];
          const railIdx: number[] = [];
          const arcPts: Array<{ x: number; y: number; z: number; rx: number; rz: number }> = [];

          for (let k = 0; k <= arcSteps; k++) {
            const s = seg.sStart + (k / arcSteps) * seg.length;
            const pt = sampleRailLoopAtDistance(loopId, s, _arcScratch);
            arcPts.push({ x: pt.x, y: pt.y3, z: pt.z, rx: -pt.tz, rz: pt.tx });
          }

          for (let k = 0; k < arcPts.length - 1; k++) {
            const a = arcPts[k];
            const b = arcPts[k + 1];
            // Trapezoidal granite ballast prism
            const atlx = a.x - a.rx * ballastTopHalfW, atlz = a.z - a.rz * ballastTopHalfW;
            const atrx = a.x + a.rx * ballastTopHalfW, atrz = a.z + a.rz * ballastTopHalfW;
            const ablx = a.x - a.rx * ballastBotHalfW, ablz = a.z - a.rz * ballastBotHalfW;
            const abrx = a.x + a.rx * ballastBotHalfW, abrz = a.z + a.rz * ballastBotHalfW;
            const btlx = b.x - b.rx * ballastTopHalfW, btlz = b.z - b.rz * ballastTopHalfW;
            const btrx = b.x + b.rx * ballastTopHalfW, btrz = b.z + b.rz * ballastTopHalfW;
            const bblx = b.x - b.rx * ballastBotHalfW, bblz = b.z - b.rz * ballastBotHalfW;
            const bbrx = b.x + b.rx * ballastBotHalfW, bbrz = b.z + b.rz * ballastBotHalfW;
            // Top
            pushRibbonQuad(ballastPos, ballastIdx, atlx, a.y + ballastTopY, atlz, atrx, a.y + ballastTopY, atrz, btrx, b.y + ballastTopY, btrz, btlx, b.y + ballastTopY, btlz);
            // Left sloped shoulder
            pushRibbonQuad(ballastPos, ballastIdx, ablx, a.y + ballastBotY, ablz, atlx, a.y + ballastTopY, atlz, btlx, b.y + ballastTopY, btlz, bblx, b.y + ballastBotY, bblz);
            // Right sloped shoulder
            pushRibbonQuad(ballastPos, ballastIdx, atrx, a.y + ballastTopY, atrz, abrx, a.y + ballastBotY, abrz, bbrx, b.y + ballastBotY, bbrz, btrx, b.y + ballastTopY, btrz);

            // Twin continuous curved steel rails
            for (const railSide of [-1, 1]) {
              const rOff = railSide * railHalfGaugeWu;
              const lOff = rOff - railHalfW;
              const hiOff = rOff + railHalfW;
              const alx = a.x + a.rx * lOff, alz = a.z + a.rz * lOff;
              const arx = a.x + a.rx * hiOff, arz = a.z + a.rz * hiOff;
              const blx = b.x + b.rx * lOff, blz = b.z + b.rz * lOff;
              const brx = b.x + b.rx * hiOff, brz = b.z + b.rz * hiOff;
              pushRibbonQuad(railPos, railIdx, alx, a.y + railTopY, alz, arx, a.y + railTopY, arz, brx, b.y + railTopY, brz, blx, b.y + railTopY, blz);
              pushRibbonQuad(railPos, railIdx, alx, a.y + railBotY, alz, alx, a.y + railTopY, alz, blx, b.y + railTopY, blz, blx, b.y + railBotY, blz);
              pushRibbonQuad(railPos, railIdx, arx, a.y + railTopY, arz, arx, a.y + railBotY, arz, brx, b.y + railBotY, brz, brx, b.y + railTopY, brz);
            }
          }

          const ballastGeo = trackGeo(new THREE.BufferGeometry());
          ballastGeo.setAttribute('position', new THREE.Float32BufferAttribute(ballastPos, 3));
          ballastGeo.setIndex(ballastIdx);
          ballastGeo.computeVertexNormals();
          const ballastMesh = new THREE.Mesh(ballastGeo, ballastMat);
          ballastMesh.receiveShadow = true;
          curvedGroup.add(ballastMesh);

          const railGeo = trackGeo(new THREE.BufferGeometry());
          railGeo.setAttribute('position', new THREE.Float32BufferAttribute(railPos, 3));
          railGeo.setIndex(railIdx);
          railGeo.computeVertexNormals();
          const railMesh = new THREE.Mesh(railGeo, railMat);
          railMesh.receiveShadow = true;
          curvedGroup.add(railMesh);

          // Radially aligned concrete sleepers & Pandrol rail fasteners along the arc
          const sleeperSpacing = 13.5;
          const sleeperCount = Math.max(4, Math.floor(seg.length / sleeperSpacing));
          const sleeperStep = seg.length / sleeperCount;
          for (let k = 0; k < sleeperCount; k++) {
            const s = seg.sStart + (k + 0.5) * sleeperStep;
            const pt = sampleRailLoopAtDistance(loopId, s, _arcScratch);
            _dummyEuler.set(-pt.pitch, pt.yaw, 0);
            _dummyQuat.setFromEuler(_dummyEuler);
            _dummyPos.set(pt.x, pt.y3 + 0.25 * yMeterToWu + 0.15, pt.z);
            _dummyMat.compose(_dummyPos, _dummyQuat, _dummyScale);
            sleeperMatrices.push(_dummyMat.clone());

            const rx = -pt.tz;
            const rz = pt.tx;
            for (const railSide of [-1, 1]) {
              _dummyPos.set(
                pt.x + rx * railSide * railHalfGaugeWu,
                pt.y3 + 0.325 * yMeterToWu + 0.15,
                pt.z + rz * railSide * railHalfGaugeWu
              );
              _dummyMat.compose(_dummyPos, _dummyQuat, _dummyScale);
              fastenerMatrices.push(_dummyMat.clone());
            }
          }
        }
      }
    }

    if (sleeperMatrices.length > 0) {
      const sleeperBox = trackGeo(
        new THREE.BoxGeometry(2.48 * xMeterToWu, 0.12 * yMeterToWu, 4.4)
      );
      const sleeperInst = new THREE.InstancedMesh(
        sleeperBox,
        sleeperMat,
        sleeperMatrices.length
      );
      sleeperInst.receiveShadow = true;
      for (let i = 0; i < sleeperMatrices.length; i++) {
        sleeperInst.setMatrixAt(i, sleeperMatrices[i]);
      }
      sleeperInst.instanceMatrix.needsUpdate = true;
      curvedGroup.add(sleeperInst);
    }
    if (fastenerMatrices.length > 0) {
      const fastenerBox = trackGeo(
        new THREE.BoxGeometry(0.24 * xMeterToWu, 0.04 * yMeterToWu, 4.8)
      );
      const fastenerInst = new THREE.InstancedMesh(
        fastenerBox,
        fastenerMat,
        fastenerMatrices.length
      );
      for (let i = 0; i < fastenerMatrices.length; i++) {
        fastenerInst.setMatrixAt(i, fastenerMatrices[i]);
      }
      fastenerInst.instanceMatrix.needsUpdate = true;
      curvedGroup.add(fastenerInst);
    }

    csmRig.setupObjectMaterials(curvedGroup);
    rootGroup.add(curvedGroup);
  };

  const attachCarLights = (
    carObj: THREE.Object3D,
    carIndex: number,
    rig: ArticulatedTrainRig
  ): void => {
    const hlGeo = trackGeo(new THREE.SphereGeometry(2.6, 8, 8));
    if (carIndex === 0) {
      const hlL = new THREE.Mesh(hlGeo, rig.headlightMat);
      const hlR = new THREE.Mesh(hlGeo, rig.headlightMat);
      hlL.position.set(-10.5, 19, 120);
      hlR.position.set(10.5, 19, 120);
      carObj.add(hlL, hlR);
    }
    if (carIndex === 3) {
      const tlL = new THREE.Mesh(hlGeo, rig.taillightMat);
      const tlR = new THREE.Mesh(hlGeo, rig.taillightMat);
      tlL.position.set(-10.5, 22, -120);
      tlR.position.set(10.5, 22, -120);
      carObj.add(tlL, tlR);
    }
    // Interior warm ceiling glow bar
    const glowBarGeo = trackGeo(new THREE.BoxGeometry(20, 1.8, 170));
    const glowBar = new THREE.Mesh(glowBarGeo, rig.cabinGlowMat);
    glowBar.position.set(0, 36, 0);
    carObj.add(glowBar);
  };

  const tryMountArticulatedTrains = (): void => {
    const hasLoco = modelRegistry.hasLoaded('env_train_loco');
    const hasCoach = modelRegistry.hasLoaded('env_train_coach');
    if (hasLoco && hasCoach) {
      for (const loopId of ALL_RAIL_LOOP_IDS) {
        const rig = trainRigs[loopId];
        if (rig.fallbackBar) {
          scene.remove(rig.fallbackBar);
          rig.fallbackBar = null;
        }
        for (let ci = 0; ci < 4; ci++) {
          if (rig.cars[ci]) continue;
          const assetId = ci === 0 ? 'env_train_loco' : 'env_train_coach';
          const obj = modelRegistry.instantiateStaticObject(assetId, {
            keepNativeAxis: true,
            castShadow,
            receiveShadow: true,
          });
          if (!obj) continue;
          obj.scale.setScalar(0.94);
          obj.rotation.order = 'YXZ';
          attachCarLights(obj, ci, rig);
          csmRig.setupObjectMaterials(obj);
          scene.add(obj);
          rig.cars[ci] = obj;
        }
      }
      return;
    }

    // Fallback: single-bar ER-9P train while articulated assets finish streaming
    if (modelRegistry.hasLoaded('env_electric_train')) {
      for (const loopId of ALL_RAIL_LOOP_IDS) {
        const rig = trainRigs[loopId];
        if (rig.cars[0] || rig.fallbackBar) continue;
        const obj = modelRegistry.instantiateStaticObject('env_electric_train', {
          keepNativeAxis: true,
          castShadow,
          receiveShadow: true,
        });
        if (!obj) continue;
        obj.scale.setScalar(0.72);
        obj.rotation.order = 'YXZ';
        csmRig.setupObjectMaterials(obj);
        scene.add(obj);
        rig.fallbackBar = obj;
      }
    }
  };

  const onAssetLoaded = (assetId: string): void => {
    if (assetId === 'env_train_track') {
      mountTracksCorridor();
    }
    if (
      assetId === 'env_train_loco' ||
      assetId === 'env_train_coach' ||
      assetId === 'env_electric_train'
    ) {
      tryMountArticulatedTrains();
    }
    mountWeaponOnArmoryRack(assetId);

    for (let i = 0; i < CUSTOM_WORLD_PLACEMENTS.length; i++) {
      const p = CUSTOM_WORLD_PLACEMENTS[i];
      if (p.assetId !== assetId || mountedPlacements.has(p.id)) continue;
      const obj = modelRegistry.instantiateStaticObject(assetId, {
        keepNativeAxis: true,
        castShadow,
        receiveShadow: true,
      });
      if (!obj) continue;
      mountedPlacements.add(p.id);
      const isModBridgeRamp = assetId === 'env_mod_bridge_ramp';
      const isModBridgeDeck =
        assetId === 'env_mod_bridge_straight' ||
        assetId === 'env_mod_bridge_short' ||
        assetId === 'env_mod_bridge_corner';
      // env_mod_bridge_ramp high deck sits 0.272m above straight/corner (2.340m vs 2.068m); sink flush!
      const rampFlushOffset = isModBridgeRamp ? -0.272 * 13.5 * p.scaleY : 0;
      const wy =
        p.absoluteY !== undefined
          ? p.absoluteY + rampFlushOffset
          : getGroundHeight(p.x, p.z) + (p.yOffset ?? 0) + rampFlushOffset;
      obj.position.set(p.x, wy, p.z);
      obj.rotation.set(0, p.rotY, 0);
      obj.scale.set(obj.scale.x * p.scaleX, obj.scale.y * p.scaleY, obj.scale.z * p.scaleZ);
      obj.updateMatrixWorld(true);

      const validation = validatePlacedCustomObject(
        obj,
        p,
        modelRegistry.getManifestEntry(assetId)?.dimensionsMeters
      );
      if (!validation.valid) {
        console.warn(
          `[CustomWorldBuilder] Excluded placement "${p.id}" (asset "${assetId}"): ${validation.reason}`
        );
        continue;
      }

      obj.traverse((ch) => {
        if ((ch as THREE.Mesh).isMesh) {
          ch.matrixAutoUpdate = false;
          ch.updateMatrix();
        }
      });
      csmRig.setupObjectMaterials(obj);
      rootGroup.add(obj);

      // Anchor grounded concrete support piers under elevated modular bridge decks
      if (isModBridgeDeck && p.absoluteY !== undefined) {
        const deckBaseY = p.absoluteY + 12;
        const pierGroundY = getGroundHeight(p.x, p.z) - 8;
        if (deckBaseY > pierGroundY + 14) {
          const pierH = deckBaseY - pierGroundY;
          const bPierGeo = trackGeo(new THREE.CylinderGeometry(11, 13, pierH, 10));
          const bPier = new THREE.Mesh(bPierGeo, pierMat);
          bPier.position.set(p.x, pierGroundY + pierH * 0.5, p.z);
          bPier.castShadow = castShadow;
          bPier.receiveShadow = true;
          bPier.matrixAutoUpdate = false;
          bPier.updateMatrix();
          rootGroup.add(bPier);
        }
      }
    }
  };

  // Eagerly check already-cached custom assets
  for (const id of modelRegistry.getCustomAssetIds()) {
    if (modelRegistry.hasLoaded(id)) {
      onAssetLoaded(id);
    }
  }

  // ---------------------------------------------------------------------------
  // 3. Per-Frame Kinematic & Lighting Sync (strictly zero allocations)
  // ---------------------------------------------------------------------------

  const updateFrame = (
    trainsInput:
      | readonly (TrainSimState | null | undefined)[]
      | TrainSimState
      | null
      | undefined,
    worldTime: number,
    nightLightStrength: number,
    alpha: number,
    focusX: number,
    focusZ: number,
    camera: THREE.Camera,
    nightLights: NightCityLightSystem,
    reducedFlashing: boolean
  ): void => {
    _activeTrainsScratch.length = 0;
    if (Array.isArray(trainsInput)) {
      for (let i = 0; i < trainsInput.length; i++) {
        const t = trainsInput[i];
        if (t) _activeTrainsScratch.push(t);
      }
    } else if (trainsInput && typeof trainsInput === 'object' && 'loopId' in trainsInput) {
      _activeTrainsScratch.push(trainsInput as TrainSimState);
    }

    // Animated Crossing Boom Barriers + Alternating Signal Beacons
    evaluateCrossingStates(1 / 60, _activeTrainsScratch, _gateStatesScratch);
    const pulse = reducedFlashing ? 1.0 : Math.sin(worldTime * 11.5) >= 0 ? 1.0 : 0.12;
    for (let i = 0; i < crossingRigs.length; i++) {
      const cr = crossingRigs[i];
      const gate = _gateStatesScratch[i];
      const closedFrac = gate ? gate.closure : 0;
      const active = gate ? gate.active : false;
      cr.lampMatA.emissiveIntensity = active ? 0.35 + pulse * 2.2 : 0.08;
      cr.lampMatB.emissiveIntensity = active ? 0.35 + (1.12 - pulse) * 2.2 : 0.08;
      const armRot = closedFrac * (Math.PI * 0.48);
      for (let b = 0; b < cr.boomPivots.length; b++) {
        cr.boomPivots[b].rotation.z = armRot;
      }
    }

    // Station canopy lighting at dusk/night
    const stLampEmissive = 0.25 + nightLightStrength * 1.45;
    for (let i = 0; i < stationLampMats.length; i++) {
      stationLampMats[i].emissiveIntensity = stLampEmissive;
    }

    // Tunnel sodium intensity & warm dynamic light near Kilpauk Tunnel
    const tunnelGlow = 0.75 + nightLightStrength * 1.15;
    for (let i = 0; i < tunnelLampMats.length; i++) {
      tunnelLampMats[i].emissiveIntensity = tunnelGlow;
    }
    const dTunnelSq =
      (focusX - ROAD_TUNNEL_ZONE.centerX) ** 2 + (focusZ - ROAD_TUNNEL_ZONE.centerY) ** 2;
    if (dTunnelSq < 950 * 950) {
      nightLights.pushDynamicLight(
        ROAD_TUNNEL_ZONE.centerX,
        getGroundHeight(ROAD_TUNNEL_ZONE.centerX, ROAD_TUNNEL_ZONE.centerY) + 72,
        ROAD_TUNNEL_ZONE.centerY,
        0xffaa44,
        420,
        310,
        65,
        14,
        2.6,
        'headlight'
      );
    }

    // Gas Station functional repair ring pulse
    if (gasBayRingMesh && gasBayRingMat) {
      const bayPulse = 0.96 + Math.sin(worldTime * 3.4) * 0.04;
      gasBayRingMesh.scale.set(
        GAS_STATION_SERVICE_BAY.radius * 0.72 * bayPulse,
        1,
        GAS_STATION_SERVICE_BAY.radius * 0.72 * bayPulse
      );
      gasBayRingMat.opacity = 0.34 + 0.16 * (0.5 + 0.5 * Math.sin(worldTime * 3.4));
    }

    // Live Articulated 4-Car Electric Trains (`east_express` & `west_suburban`)
    for (let ti = 0; ti < _activeTrainsScratch.length; ti++) {
      const tr = _activeTrainsScratch[ti];
      const rig = trainRigs[tr.loopId];
      if (!rig) continue;

      const dS = signedShortestArcDelta(tr.loopId, tr.prevS, tr.s);
      const interpS = wrapLoopS(tr.loopId, tr.prevS + dS * alpha);
      computeArticulatedCarPoses(tr.loopId, interpS, 1, _interpCarPoses);

      const derailShake =
        tr.derailedTimer > 0 ? Math.sin(worldTime * 28) * 0.14 : 0;

      if (rig.cars[0]) {
        for (let ci = 0; ci < 4; ci++) {
          const carObj = rig.cars[ci];
          if (!carObj) continue;
          const pose = _interpCarPoses[ci];
          carObj.position.set(
            pose.x + (tr.derailedTimer > 0 ? (ci % 2 === 0 ? 7 : -7) : 0),
            pose.y3 + 0.45,
            pose.z
          );
          carObj.rotation.set(-pose.pitch, pose.yaw, derailShake);
          if ((carObj as THREE.LOD).isLOD) {
            (carObj as THREE.LOD).update(camera);
          }
        }
      } else if (rig.fallbackBar) {
        const pose = _interpCarPoses[1];
        rig.fallbackBar.position.set(pose.x, pose.y3 + 0.45, pose.z);
        rig.fallbackBar.rotation.set(-pose.pitch, pose.yaw, derailShake);
        if ((rig.fallbackBar as THREE.LOD).isLOD) {
          (rig.fallbackBar as THREE.LOD).update(camera);
        }
      }

      rig.headlightMat.emissiveIntensity = tr.headlightsOn ? 2.5 : 0.3;
      rig.taillightMat.emissiveIntensity = 1.45;
      rig.cabinGlowMat.emissiveIntensity = 0.25 + nightLightStrength * 1.15;

      const headPose = _interpCarPoses[0];
      const dTrainSq = (focusX - headPose.x) ** 2 + (focusZ - headPose.z) ** 2;
      if (tr.headlightsOn && dTrainSq < 2100 * 2100) {
        const fwdX = Math.sin(headPose.yaw);
        const fwdZ = Math.cos(headPose.yaw);
        const beamX = headPose.x + fwdX * 195;
        const beamZ = headPose.z + fwdZ * 195;
        nightLights.pushDynamicLight(
          beamX,
          headPose.y3 + 26,
          beamZ,
          0xfff0c4,
          640 * Math.max(0.45, nightLightStrength),
          340,
          80,
          16,
          3.4,
          'headlight'
        );
      }
    }
  };

  const dispose = (): void => {
    scene.remove(rootGroup);
    for (const loopId of ALL_RAIL_LOOP_IDS) {
      const rig = trainRigs[loopId];
      for (const car of rig.cars) {
        if (car) scene.remove(car);
      }
      if (rig.fallbackBar) scene.remove(rig.fallbackBar);
    }
  };

  return {
    rootGroup,
    onAssetLoaded,
    updateFrame,
    dispose,
  };
}
