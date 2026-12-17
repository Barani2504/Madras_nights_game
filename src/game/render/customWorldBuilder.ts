import * as THREE from 'three';
import type { CsmShadowRig } from './csmShadows';
import type { NightCityLightSystem } from './nightLightPool';
import type { ModelRegistry } from './modelRegistry';
import { ALL_CUSTOM_WEAPON_ASSET_IDS } from './customAssetMapping';
import { getRailwayDeckElevation, type TrainSimState } from '../systems/trainSimulation';
import {
  CUSTOM_WORLD_PLACEMENTS,
  GAS_STATION_SERVICE_BAY,
  HINDU_TEMPLE_PRECINCT,
  RAIL_CORRIDOR_MAX_Y,
  RAIL_CORRIDOR_MIN_Y,
  RAIL_CORRIDOR_X,
  RAIL_LEVEL_CROSSING_YS,
  ROAD_TUNNEL_ZONE,
} from '../world/madrasCustomWorld';
import { getGroundHeight } from '../world/terrainHeight';

export interface CustomWorldController {
  readonly rootGroup: THREE.Group;
  onAssetLoaded: (assetId: string) => void;
  updateFrame: (
    train: TrainSimState | null | undefined,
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

/**
 * Builds and manages all custom 3D `.glb` world architecture, infrastructure, railway corridor,
 * live ER-9P electric train visuals, level crossings, sodium-lit road tunnel, functional gas bay,
 * and Armory Weapon Showcase Racks with zero per-frame heap allocations.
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
  let trainObj: THREE.Object3D | null = null;
  let trainHeadlightMat: THREE.MeshStandardMaterial | null = null;
  let trainTaillightMat: THREE.MeshStandardMaterial | null = null;

  const crossingLampMats: THREE.MeshStandardMaterial[] = [];
  const tunnelLampMats: THREE.MeshStandardMaterial[] = [];
  let gasBayRingMesh: THREE.Mesh | null = null;
  let gasBayRingMat: THREE.MeshBasicMaterial | null = null;

  // ---------------------------------------------------------------------------
  // 1. Static Scenic Foundations: Rail River Trestle, Level Crossings, Temple Plaza,
  //    Tunnel Sodium Bulbs, Gas Bay Pad, and Armory Weapon Racks
  // ---------------------------------------------------------------------------

  // Railway trestle bridge over Cooum River (y = 5400..7120 along RAIL_CORRIDOR_X)
  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x3b444d, roughness: 0.56, metalness: 0.72 })
  );
  const sleeperBallastMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x4b4640, roughness: 0.92, metalness: 0.08 })
  );
  const pierMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x625a51, roughness: 0.88, metalness: 0.08 })
  );
  const crossingPoleMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xd8dce0, roughness: 0.45, metalness: 0.5 })
  );
  const crossingStripeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xc92a2a, roughness: 0.48, metalness: 0.25 })
  );

  const deckSegGeo = trackGeo(new THREE.BoxGeometry(58, 6.5, 118));
  const trestleGroup = new THREE.Group();
  trestleGroup.name = 'rail_river_trestle';
  for (let z = 5440; z <= 7080; z += 112) {
    const zNext = z + 112;
    const h0 = getRailwayDeckElevation(z);
    const h1 = getRailwayDeckElevation(zNext);
    const midH = (h0 + h1) * 0.5;
    const pitch = Math.atan2(h1 - h0, 112);
    const deck = new THREE.Mesh(deckSegGeo, z > 5800 && z < 6720 ? steelMat : sleeperBallastMat);
    deck.position.set(RAIL_CORRIDOR_X, midH - 3.6, (z + zNext) * 0.5);
    deck.rotation.x = -pitch;
    deck.castShadow = castShadow;
    deck.receiveShadow = true;
    trestleGroup.add(deck);
  }
  const railPierGeo = trackGeo(new THREE.BoxGeometry(44, 78, 22));
  for (let pz = 5880; pz <= 6640; pz += 190) {
    const deckH = getRailwayDeckElevation(pz);
    const pier = new THREE.Mesh(railPierGeo, pierMat);
    pier.position.set(RAIL_CORRIDOR_X, deckH - 41, pz);
    pier.castShadow = castShadow;
    pier.receiveShadow = true;
    trestleGroup.add(pier);
  }
  rootGroup.add(trestleGroup);

  // Railway Level Crossing Gantries at all 6 E-W Arterial Intersections
  const postGeo = trackGeo(new THREE.CylinderGeometry(1.6, 1.8, 34, 8));
  const armGeo = trackGeo(new THREE.BoxGeometry(36, 1.4, 1.4));
  const beaconGeo = trackGeo(new THREE.SphereGeometry(2.6, 10, 8));
  for (let ci = 0; ci < RAIL_LEVEL_CROSSING_YS.length; ci++) {
    const cy = RAIL_LEVEL_CROSSING_YS[ci];
    for (const sideX of [-92, 92]) {
      const gx = RAIL_CORRIDOR_X + sideX;
      const gz = cy - 84;
      const gy = getGroundHeight(gx, gz);
      const post = new THREE.Mesh(postGeo, crossingPoleMat);
      post.position.set(gx, gy + 17, gz);
      post.castShadow = castShadow;
      rootGroup.add(post);

      const band = new THREE.Mesh(armGeo, crossingStripeMat);
      band.position.set(gx + (sideX < 0 ? 16 : -16), gy + 24, gz);
      rootGroup.add(band);

      const lampMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x3b0b0e,
          emissive: 0xff1e2d,
          emissiveIntensity: 0.1,
          roughness: 0.25,
        })
      );
      crossingLampMats.push(lampMat);
      const lamp = new THREE.Mesh(beaconGeo, lampMat);
      lamp.position.set(gx, gy + 35, gz);
      rootGroup.add(lamp);
    }
  }

  // Kilpauk / Chintadripet Dual-Bore Road Tunnel Overhead Sodium Lights (down BOTH lanes x=5638.5 & 5773.5)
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

  // Egmore Central Station Raised Boarding Platform Apron beside RAIL_CORRIDOR_X
  const platformGeo = trackGeo(new THREE.BoxGeometry(165, 8.5, 580));
  const platformMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x867e72, roughness: 0.88, metalness: 0.06 })
  );
  const platformMesh = new THREE.Mesh(platformGeo, platformMat);
  platformMesh.position.set(
    9010,
    getGroundHeight(9010, 8420) + 2.2,
    8420
  );
  platformMesh.receiveShadow = true;
  platformMesh.castShadow = castShadow;
  rootGroup.add(platformMesh);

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
    const proto = modelRegistry.instantiateStaticObject('env_train_track', {
      keepNativeAxis: true,
      castShadow: false,
      receiveShadow: true,
    });
    if (!proto) return;
    mountedTracks = true;
    const stepZ = 400;
    let segIdx = 0;
    for (let tz = RAIL_CORRIDOR_MIN_Y + 200; tz <= RAIL_CORRIDOR_MAX_Y - 200; tz += stepZ) {
      const seg = segIdx === 0 ? proto : modelRegistry.instantiateStaticObject('env_train_track', {
        keepNativeAxis: true,
        castShadow: false,
        receiveShadow: true,
      });
      if (!seg) break;
      segIdx++;
      const h0 = getRailwayDeckElevation(tz - stepZ * 0.5);
      const h1 = getRailwayDeckElevation(tz + stepZ * 0.5);
      const midH = (h0 + h1) * 0.5;
      const pitch = Math.atan2(h1 - h0, stepZ);
      // Center slightly asymmetric X (-0.247m) & Z (-1.284m) sleeper bed onto RAIL_CORRIDOR_X & broaden gauge cleanly
      seg.position.set(
        RAIL_CORRIDOR_X + 0.247 * 13.5 * 2.4,
        midH + 0.35,
        tz + 1.284 * 13.5
      );
      seg.rotation.set(-pitch, 0, 0);
      seg.scale.set(seg.scale.x * 2.4, seg.scale.y * 1.35, seg.scale.z * 1.0);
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
  };

  const mountElectricTrain = (): void => {
    if (trainObj) return;
    const obj = modelRegistry.instantiateStaticObject('env_electric_train', {
      keepNativeAxis: true,
      castShadow,
      receiveShadow: true,
    });
    if (!obj) return;
    obj.scale.setScalar(0.72);
    trainHeadlightMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfff3d1,
        emissive: 0xffe49c,
        emissiveIntensity: 2.2,
      })
    );
    trainTaillightMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xff2233,
        emissive: 0xff1122,
        emissiveIntensity: 1.5,
      })
    );
    const hlGeo = trackGeo(new THREE.SphereGeometry(2.6, 8, 8));
    const hlL = new THREE.Mesh(hlGeo, trainHeadlightMat);
    const hlR = new THREE.Mesh(hlGeo, trainHeadlightMat);
    hlL.position.set(-10.5, 19, 482);
    hlR.position.set(10.5, 19, 482);
    const tlL = new THREE.Mesh(hlGeo, trainTaillightMat);
    const tlR = new THREE.Mesh(hlGeo, trainTaillightMat);
    tlL.position.set(-10.5, 22, -482);
    tlR.position.set(10.5, 22, -482);
    obj.add(hlL, hlR, tlL, tlR);
    csmRig.setupObjectMaterials(obj);
    scene.add(obj);
    trainObj = obj;
  };

  const onAssetLoaded = (assetId: string): void => {
    if (assetId === 'env_train_track') {
      mountTracksCorridor();
    }
    if (assetId === 'env_electric_train') {
      mountElectricTrain();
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

  // Eagerly check already-cached custom assets (important if preloaded before renderer init)
  for (const id of modelRegistry.getCustomAssetIds()) {
    if (modelRegistry.hasLoaded(id)) {
      onAssetLoaded(id);
    }
  }

  // ---------------------------------------------------------------------------
  // 3. Per-Frame Kinematic & Lighting Sync (strictly zero allocations)
  // ---------------------------------------------------------------------------

  const updateFrame = (
    train: TrainSimState | null | undefined,
    worldTime: number,
    nightLightStrength: number,
    alpha: number,
    focusX: number,
    focusZ: number,
    camera: THREE.Camera,
    nightLights: NightCityLightSystem,
    reducedFlashing: boolean
  ): void => {
    // Crossing beacon pulse when train approaches
    const warning = Boolean(train?.crossingWarningActive);
    const pulse = reducedFlashing ? 1.0 : Math.sin(worldTime * 11.5) >= 0 ? 1.0 : 0.15;
    for (let i = 0; i < crossingLampMats.length; i++) {
      const m = crossingLampMats[i];
      const alt = i % 2 === 0 ? pulse : 1.15 - pulse;
      m.emissiveIntensity = warning ? 0.3 + alt * 2.2 : 0.08;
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

    // Live ER-9P Electric Train Transform + Dynamic Headlights + LOD
    if (train && trainObj) {
      const ty = train.prevY + (train.y - train.prevY) * alpha;
      const elev = getRailwayDeckElevation(ty);
      const frontY = getRailwayDeckElevation(ty + train.direction * 220);
      const backY = getRailwayDeckElevation(ty - train.direction * 220);
      const slopePitch = Math.atan2(frontY - backY, 440);

      trainObj.position.set(train.x, elev + 0.4, ty);
      trainObj.rotation.set(-slopePitch, train.direction >= 0 ? 0 : Math.PI, 0);
      if ((trainObj as THREE.LOD).isLOD) {
        (trainObj as THREE.LOD).update(camera);
      }

      if (trainHeadlightMat) {
        trainHeadlightMat.emissiveIntensity = train.headlightsOn ? 2.4 : 0.3;
      }
      if (trainTaillightMat) {
        trainTaillightMat.emissiveIntensity = 1.4;
      }

      const dTrainSq = (focusX - train.x) ** 2 + (focusZ - ty) ** 2;
      if (train.headlightsOn && dTrainSq < 1800 * 1800) {
        const beamZ = ty + train.direction * 395;
        nightLights.pushDynamicLight(
          train.x,
          getRailwayDeckElevation(beamZ) + 26,
          beamZ,
          0xfff0c4,
          620 * Math.max(0.4, nightLightStrength),
          320,
          75,
          16,
          3.4,
          'headlight'
        );
      }
    }
  };

  const dispose = (): void => {
    scene.remove(rootGroup);
    if (trainObj) {
      scene.remove(trainObj);
      trainObj = null;
    }
  };

  return {
    rootGroup,
    onAssetLoaded,
    updateFrame,
    dispose,
  };
}
