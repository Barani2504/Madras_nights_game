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
} from '../world/madrasCustomWorld';
import {
  ALL_RAIL_LOOP_IDS,
  RAIL_LEVEL_CROSSINGS,
  RAIL_LOOPS,
  RAIL_RIVER_VIADUCT_XS,
  RAIL_STATIONS,
  RAIL_TRESTLE_Z_MAX,
  RAIL_TRESTLE_Z_MIN,
  buildLoopTrackPlacements,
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

  // 1a. Four Cooum River Steel Rail Viaducts (`2300`, `9066`, `9140`, `15820`)
  const deckSegGeo = trackGeo(new THREE.BoxGeometry(58, 6.5, 118));
  const railPierGeo = trackGeo(new THREE.BoxGeometry(44, 78, 22));
  const trussChordGeo = trackGeo(new THREE.BoxGeometry(4.5, 4.5, 860));
  const trussPillarGeo = trackGeo(new THREE.BoxGeometry(4.5, 42, 4.5));

  for (const span of RAIL_RIVER_VIADUCT_XS) {
    const trestleGroup = new THREE.Group();
    trestleGroup.name = `viaduct_${span.id}`;
    for (let z = span.zMin + 40; z <= span.zMax - 40; z += 112) {
      const zNext = z + 112;
      const h0 = getNetworkRailElevation(span.x, z);
      const h1 = getNetworkRailElevation(span.x, zNext);
      const midH = (h0 + h1) * 0.5;
      const pitch = Math.atan2(h1 - h0, 112);
      const deck = new THREE.Mesh(
        deckSegGeo,
        z > 5800 && z < 6720 ? steelMat : sleeperBallastMat
      );
      deck.position.set(span.x, midH - 3.6, (z + zNext) * 0.5);
      deck.rotation.x = -pitch;
      deck.castShadow = castShadow;
      deck.receiveShadow = true;
      trestleGroup.add(deck);
    }
    for (let pz = 5880; pz <= 6640; pz += 190) {
      const deckH = getNetworkRailElevation(span.x, pz);
      const pier = new THREE.Mesh(railPierGeo, pierMat);
      pier.position.set(span.x, deckH - 41, pz);
      pier.castShadow = castShadow;
      pier.receiveShadow = true;
      trestleGroup.add(pier);
    }
    // Overhead steel Warren through-truss framing over the main Cooum channel
    if (span.x !== 9066) {
      const spanCenterZ = 6260;
      const trussX = span.x === 9140 ? 9103 : span.x;
      const halfSpanW = span.x === 9140 ? 64 : 30;
      const trussBaseY = getNetworkRailElevation(span.x, spanCenterZ);
      for (const side of [-1, 1]) {
        const topChord = new THREE.Mesh(trussChordGeo, darkSteelMat);
        topChord.position.set(trussX + side * halfSpanW, trussBaseY + 46, spanCenterZ);
        trestleGroup.add(topChord);
        for (let tz = spanCenterZ - 380; tz <= spanCenterZ + 380; tz += 152) {
          const post = new THREE.Mesh(trussPillarGeo, darkSteelMat);
          post.position.set(trussX + side * halfSpanW, trussBaseY + 23, tz);
          trestleGroup.add(post);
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

  // 1a-ii. Elevated Concrete Marina Beach & Harbour Row MRTS Viaduct + Straddling Road Portal-Bents
  const mrtsGroup = new THREE.Group();
  mrtsGroup.name = 'marina_mrts_elevated_viaduct';
  const mrtsDeckGeo = trackGeo(new THREE.BoxGeometry(62, 8.5, 128));
  const mrtsParapetGeo = trackGeo(new THREE.BoxGeometry(4, 5.5, 128));
  const mrtsPierColGeo = trackGeo(new THREE.BoxGeometry(14, 1, 14));
  const mrtsCrossheadGeo = trackGeo(new THREE.BoxGeometry(156, 10, 16));
  const mrtsSamples = buildLoopTrackPlacements('east_express', 122);

  for (let i = 0; i < mrtsSamples.length; i++) {
    const pt = mrtsSamples[i];
    const mrtsFactor = getMarinaMrtsFactor(pt.x, pt.z);
    if (mrtsFactor <= 0.04) continue;
    const terrainY = getBaseTerrainHeight(pt.x, pt.z);
    if (pt.y3 <= terrainY + 8) continue;

    const spanGrp = new THREE.Group();
    spanGrp.position.set(pt.x, pt.y3 - 4.4, pt.z);
    spanGrp.rotation.order = 'YXZ';
    spanGrp.rotation.set(-pt.pitch, pt.yaw, 0);

    const deck = new THREE.Mesh(mrtsDeckGeo, pierMat);
    deck.castShadow = castShadow;
    deck.receiveShadow = true;
    spanGrp.add(deck);

    for (const side of [-1, 1]) {
      const parapet = new THREE.Mesh(mrtsParapetGeo, sleeperBallastMat);
      parapet.position.set(side * 29, 5.5, 0);
      parapet.receiveShadow = true;
      spanGrp.add(parapet);
    }

    spanGrp.updateMatrixWorld(true);
    spanGrp.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.matrixAutoUpdate = false;
        o.updateMatrix();
      }
    });
    mrtsGroup.add(spanGrp);

    // Every ~488 wu along elevated corridor, place a wide concrete portal-bent straddling road lanes
    if (i % 4 === 0 && mrtsFactor > 0.38) {
      const portalGrp = new THREE.Group();
      portalGrp.position.set(pt.x, 0, pt.z);
      portalGrp.rotation.y = pt.yaw;

      const crosshead = new THREE.Mesh(mrtsCrossheadGeo, pierMat);
      crosshead.position.set(0, pt.y3 - 12.5, 0);
      crosshead.castShadow = castShadow;
      crosshead.receiveShadow = true;
      portalGrp.add(crosshead);

      const cosY = Math.cos(pt.yaw);
      const sinY = Math.sin(pt.yaw);
      for (const side of [-1, 1]) {
        const legX = pt.x + cosY * side * 72;
        const legZ = pt.z - sinY * side * 72;
        const legGroundY = getGroundHeight(legX, legZ) - 6;
        const colH = Math.max(12, pt.y3 - 11 - legGroundY);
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
    for (const loopId of ALL_RAIL_LOOP_IDS) {
      const placements = buildLoopTrackPlacements(loopId, 392);
      for (let i = 0; i < placements.length; i++) {
        const pt = placements[i];
        const seg = modelRegistry.instantiateStaticObject('env_train_track', {
          keepNativeAxis: true,
          castShadow: false,
          receiveShadow: true,
        });
        if (!seg) break;

        // Track GLB is centered at (0, 0, 0) with minY=0 — mount directly onto spline centerline
        seg.position.set(pt.x, pt.y3 + 0.15, pt.z);
        seg.rotation.order = 'YXZ';
        seg.rotation.set(-pt.pitch, pt.yaw, 0);
        seg.scale.set(
          seg.scale.x * widthScale,
          seg.scale.y * 1.25,
          seg.scale.z * 1.02
        );
        seg.updateMatrixWorld(true);
        seg.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) {
            o.matrixAutoUpdate = false;
            o.updateMatrix();
          }
        });
        csmRig.setupObjectMaterials(seg);
        rootGroup.add(seg);
      }
    }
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
      const wy =
        p.absoluteY !== undefined
          ? p.absoluteY
          : getGroundHeight(p.x, p.z) + (p.yOffset ?? 0);
      obj.position.set(p.x, wy, p.z);
      obj.rotation.set(0, p.rotY, 0);
      obj.scale.set(obj.scale.x * p.scaleX, obj.scale.y * p.scaleY, obj.scale.z * p.scaleZ);
      obj.updateMatrixWorld(true);
      obj.traverse((ch) => {
        if ((ch as THREE.Mesh).isMesh) {
          ch.matrixAutoUpdate = false;
          ch.updateMatrix();
        }
      });
      csmRig.setupObjectMaterials(obj);
      rootGroup.add(obj);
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
