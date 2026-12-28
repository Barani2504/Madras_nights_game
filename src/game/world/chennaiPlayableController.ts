import * as THREE from 'three';
import type { ChennaiMacroLayerController } from '../render/chennaiGeoRenderer';
import type { ModelRegistry } from '../render/modelRegistry';
import { getNearestRealChennaiArea } from '../render/chennaiMap2D';
import { instantiateGroundedGlb } from '../render/chennaiCustomModels';
import { chennaiLatLonToMacroWorld, REAL_CHENNAI_POIS } from './worldCoords';
import { SpatialHashGrid } from '../spatialGrid';
import { CHENNAI_LAYER_Y } from './chennaiSectorElevation';
import {
  getPedestrianWalkSpeedWu,
  resolveSafeVehicleExitPos,
  stepHumanVertical,
} from './humanGameplay';
import { HUMAN_REFERENCES, MACRO_WU_PER_METER, metersToWu } from './units';
import {
  AIRCRAFT_GLB_IDS,
  type AircraftKind,
  bindAircraftGlbRotors,
  buildAeroplaneMesh,
  buildHelicopterMesh,
  stepAircraftPhysics,
} from './chennaiAircraft';

export type ChennaiServiceKind = 'safehouse' | 'tea_stall' | 'garage' | 'arms';

export interface ChennaiServicePoi {
  readonly id: string;
  readonly lat: number;
  readonly lon: number;
  readonly kind: ChennaiServiceKind;
  readonly radarKind: 'hideout' | 'ally';
  readonly label: string;
  readonly prompt: string;
}

export interface ChennaiServiceResult {
  kind: ChennaiServiceKind;
  label: string;
  message: string;
  repairedVehicle?: boolean;
}

export const CHENNAI_SERVICE_POIS: readonly ChennaiServicePoi[] = [
  {
    id: 'marina_safehouse',
    lat: 13.0500,
    lon: 80.2824,
    kind: 'safehouse',
    radarKind: 'hideout',
    label: 'Marina Promenade Safehouse',
    prompt: 'Press F · Rest, Save & Clear Heat',
  },
  {
    id: 'mylapore_tea_stall',
    lat: 13.0338,
    lon: 80.2698,
    kind: 'tea_stall',
    radarKind: 'ally',
    label: 'Mylapore Tea Stall & Rest',
    prompt: 'Press F · Chai & Full Health',
  },
  {
    id: 'tnagar_garage',
    lat: 13.0418,
    lon: 80.2341,
    kind: 'garage',
    radarKind: 'ally',
    label: 'T. Nagar Pay-n-Spray Garage',
    prompt: 'Press F · Repair, Respray & Clear Heat',
  },
  {
    id: 'georgetown_arms',
    lat: 13.0906,
    lon: 80.2856,
    kind: 'arms',
    radarKind: 'ally',
    label: 'George Town Arms Supply',
    prompt: 'Press F · Refill All Ammo',
  },
  {
    id: 'omr_garage',
    lat: 12.9788,
    lon: 80.2508,
    kind: 'garage',
    radarKind: 'hideout',
    label: 'OMR IT Corridor Garage',
    prompt: 'Press F · Repair, Respray & Clear Heat',
  },
] as const;

const RESPRAY_COLORS = [0x0ea5e9, 0xef4444, 0x10b981, 0xf59e0b, 0xf8fafc, 0x334155, 0x6366f1];

/**
 * chennaiPlayableController.ts — Real-time playable GTA-style avatar & vehicle controller
 * operating directly inside the Real Greater Chennai 3D world (`1.35 wu/m`).
 *
 * Manages:
 * - On-foot player character (Kai) grounded on real Chennai OSM roads & sidewalks
 * - 18+ drivable custom GLB vehicles (cars, autos, motorbikes, police cruisers) with
 *   instant composite Three.js car fallbacks
 * - Building collision sliding against real OSM footprints (`buildings.bin`)
 * - Arcade vehicle physics (accel, reverse, steer, Space handbrake drift, Shift boost)
 * - Fast teleport to any Chennai landmark or railway station (snapped to nearest road)
 * - Live HUD patch (speed, vehicle name, prompt, street name, coordinates, waypoint)
 */

export interface ChennaiVehicleSpec {
  readonly assetId: string;
  readonly displayName: string;
  readonly kind: 'car' | 'auto' | 'bike' | 'police' | 'sports' | 'helicopter' | 'aeroplane';
  readonly targetHeightWu: number;
  readonly maxFootprintWu: number;
  readonly maxSpeedWu: number;
  readonly accelWu: number;
  readonly turnRate: number;
  readonly bodyColor: number;
}

export const CHENNAI_DRIVABLE_CATALOG: readonly ChennaiVehicleSpec[] = [
  {
    assetId: 'veh_porsche_992',
    displayName: 'Marina GT 992',
    kind: 'sports',
    targetHeightWu: 3.6,
    maxFootprintWu: 12.6,
    maxSpeedWu: 118,
    accelWu: 78,
    turnRate: 2.35,
    bodyColor: 0xe11d48,
  },
  {
    assetId: 'veh_alfa_stradale',
    displayName: 'Coromandel Stradale',
    kind: 'sports',
    targetHeightWu: 3.4,
    maxFootprintWu: 12.8,
    maxSpeedWu: 124,
    accelWu: 84,
    turnRate: 2.4,
    bodyColor: 0xd97706,
  },
  {
    assetId: 'veh_police_cruiser',
    displayName: 'Chennai Police Cruiser',
    kind: 'police',
    targetHeightWu: 3.9,
    maxFootprintWu: 12.5,
    maxSpeedWu: 98,
    accelWu: 66,
    turnRate: 2.15,
    bodyColor: 0x0f172a,
  },
  {
    assetId: 'veh_tuktuk',
    displayName: 'Chennai Auto-Rickshaw',
    kind: 'auto',
    targetHeightWu: 4.5,
    maxFootprintWu: 8.2,
    maxSpeedWu: 62,
    accelWu: 46,
    turnRate: 2.9,
    bodyColor: 0xfbbf24,
  },
  {
    assetId: 'veh_city_car_1',
    displayName: 'Anna Salai Sedan',
    kind: 'car',
    targetHeightWu: 3.8,
    maxFootprintWu: 11.8,
    maxSpeedWu: 84,
    accelWu: 54,
    turnRate: 2.1,
    bodyColor: 0xe2e8f0,
  },
  {
    assetId: 'veh_city_car_2',
    displayName: 'Mylapore Hatchback',
    kind: 'car',
    targetHeightWu: 3.7,
    maxFootprintWu: 11.2,
    maxSpeedWu: 82,
    accelWu: 56,
    turnRate: 2.25,
    bodyColor: 0x38bdf8,
  },
  {
    assetId: 'veh_city_car_3',
    displayName: 'Guindy Taxi',
    kind: 'car',
    targetHeightWu: 3.8,
    maxFootprintWu: 11.6,
    maxSpeedWu: 80,
    accelWu: 52,
    turnRate: 2.15,
    bodyColor: 0xf59e0b,
  },
  {
    assetId: 'veh_city_car_4',
    displayName: 'Egmore Coupe',
    kind: 'car',
    targetHeightWu: 3.6,
    maxFootprintWu: 11.2,
    maxSpeedWu: 88,
    accelWu: 58,
    turnRate: 2.25,
    bodyColor: 0x10b981,
  },
  {
    assetId: 'veh_rusty_sedan',
    displayName: 'Classic Heritage Sedan',
    kind: 'car',
    targetHeightWu: 4.0,
    maxFootprintWu: 12.2,
    maxSpeedWu: 74,
    accelWu: 46,
    turnRate: 1.95,
    bodyColor: 0xcbd5e1,
  },
  {
    assetId: 'veh_classic_motorbike',
    displayName: 'Royal Bullet 350',
    kind: 'bike',
    targetHeightWu: 3.4,
    maxFootprintWu: 6.4,
    maxSpeedWu: 92,
    accelWu: 72,
    turnRate: 2.95,
    bodyColor: 0x1f2937,
  },
  {
    assetId: 'veh_street_motorbike',
    displayName: 'Bay Street Racer',
    kind: 'bike',
    targetHeightWu: 3.3,
    maxFootprintWu: 6.4,
    maxSpeedWu: 102,
    accelWu: 80,
    turnRate: 3.05,
    bodyColor: 0xef4444,
  },
  {
    assetId: 'veh_nmax_scooter',
    displayName: 'Marina Scooter',
    kind: 'bike',
    targetHeightWu: 3.2,
    maxFootprintWu: 5.8,
    maxSpeedWu: 68,
    accelWu: 52,
    turnRate: 3.1,
    bodyColor: 0x64748b,
  },
  {
    assetId: 'veh_police_harley',
    displayName: 'Traffic Patrol Bike',
    kind: 'bike',
    targetHeightWu: 3.5,
    maxFootprintWu: 6.8,
    maxSpeedWu: 98,
    accelWu: 76,
    turnRate: 2.8,
    bodyColor: 0x1d4ed8,
  },
  {
    assetId: 'veh_raider_moto',
    displayName: 'Coastal Scrambler',
    kind: 'bike',
    targetHeightWu: 3.3,
    maxFootprintWu: 6.5,
    maxSpeedWu: 94,
    accelWu: 74,
    turnRate: 2.9,
    bodyColor: 0x64748b,
  },
];

export interface PlayableChennaiInput {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  sprint: boolean;
  handbrake: boolean;
  stickX?: number;
  stickY?: number;
}

export interface PlayableChennaiRadarBlip {
  x: number;
  z: number;
  yaw?: number;
  kind: 'vehicle' | 'police' | 'target' | 'hideout' | 'ally';
}

export interface PlayableChennaiHudState {
  x: number;
  z: number;
  y: number;
  yaw: number;
  speedKmh: number;
  inVehicle: boolean;
  vehicleName: string;
  vehicleHpPct: number;
  nearbyPrompt: string | null;
  areaLabel: string;
  streetName: string;
  vehicleCount: number;
  overview: boolean;
  hornPulse: number;
  radarBlips: PlayableChennaiRadarBlip[];
}

interface DrivableVehicleInstance {
  id: number;
  spec: ChennaiVehicleSpec;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  hp: number;
  bodyPitch: number;
  bodyRoll: number;
  group: THREE.Group;
  fallbackGroup: THREE.Group;
  glbMounted: boolean;
  wheels: THREE.Mesh[];
  taillightMat: THREE.MeshStandardMaterial | null;
  vy?: number;
  mainRotor?: THREE.Object3D;
  tailRotor?: THREE.Object3D;
  propeller?: THREE.Object3D;
  strobeMat?: THREE.MeshStandardMaterial;
}

interface PedestrianNpc {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  phase: number;
  walkTimer: number;
  isPoliceOfficer: boolean;
  policeGlbMounted: boolean;
  citizenGlbMounted: boolean;
  group: THREE.Group;
  fallbackBody: THREE.Group;
  glbWrapper?: THREE.Object3D;
  rigBones?: RiggedCharacterBones;
  umbrella: THREE.Group;
  legL: THREE.Mesh;
  legR: THREE.Mesh;
  armL: THREE.Mesh;
  armR: THREE.Mesh;
}

interface RiggedCharacterBones {
  hips: THREE.Bone | null;
  spine: THREE.Bone | null;
  head: THREE.Bone | null;
  armL: THREE.Bone | null;
  armR: THREE.Bone | null;
  forearmL: THREE.Bone | null;
  forearmR: THREE.Bone | null;
  thighL: THREE.Bone | null;
  thighR: THREE.Bone | null;
  shinL: THREE.Bone | null;
  shinR: THREE.Bone | null;
}

function bindAndRelaxCharacterRig(root: THREE.Object3D): RiggedCharacterBones {
  const map = new Map<string, THREE.Bone>();
  root.traverse((obj) => {
    const b = obj as THREE.Bone;
    if (b.isBone && b.name) {
      map.set(b.name.toLowerCase(), b);
    }
  });
  const bones: RiggedCharacterBones = {
    hips: map.get('hips') ?? null,
    spine: map.get('spine') ?? null,
    head: map.get('head') ?? null,
    armL: map.get('arm_l') ?? null,
    armR: map.get('arm_r') ?? null,
    forearmL: map.get('forearm_l') ?? null,
    forearmR: map.get('forearm_r') ?? null,
    thighL: map.get('thigh_l') ?? null,
    thighR: map.get('thigh_r') ?? null,
    shinL: map.get('shin_l') ?? null,
    shinR: map.get('shin_r') ?? null,
  };
  // Relax T-pose into natural standing posture (GLB arms extend along +/-X)
  if (bones.armL) {
    bones.armL.rotation.z = -1.24;
    bones.armL.rotation.x = 0.08;
  }
  if (bones.armR) {
    bones.armR.rotation.z = 1.24;
    bones.armR.rotation.x = 0.08;
  }
  if (bones.forearmL) {
    bones.forearmL.rotation.z = -0.14;
    bones.forearmL.rotation.y = 0.16;
  }
  if (bones.forearmR) {
    bones.forearmR.rotation.z = 0.14;
    bones.forearmR.rotation.y = -0.16;
  }
  return bones;
}

function animateCharacterRig(bones: RiggedCharacterBones, swing: number, idleBreath = 0): void {
  if (bones.thighL) {
    bones.thighL.rotation.x = swing;
    bones.thighL.rotation.z = 0;
  }
  if (bones.thighR) {
    bones.thighR.rotation.x = -swing;
    bones.thighR.rotation.z = 0;
  }
  if (bones.shinL) bones.shinL.rotation.x = 0;
  if (bones.shinR) bones.shinR.rotation.x = 0;
  if (bones.armL) {
    bones.armL.rotation.z = -1.24;
    bones.armL.rotation.x = 0.08 - swing * 0.62 + idleBreath * 0.04;
    bones.armL.rotation.y = 0;
  }
  if (bones.armR) {
    bones.armR.rotation.z = 1.24;
    bones.armR.rotation.x = 0.08 + swing * 0.62 + idleBreath * 0.04;
    bones.armR.rotation.y = 0;
  }
  if (bones.forearmL) {
    bones.forearmL.rotation.set(0, 0.16, -0.14);
  }
  if (bones.forearmR) {
    bones.forearmR.rotation.set(0, -0.16, 0.14);
  }
  if (bones.spine) {
    bones.spine.rotation.x = Math.abs(swing) * 0.08 + idleBreath * 0.02;
    bones.spine.rotation.z = 0;
  }
  if (bones.head) {
    bones.head.rotation.x = 0;
  }
}

interface BikeSeatSpec {
  y: number;
  z: number;
  scale: number;
  lean: number;
  isAuto?: boolean;
}

// Computed directly from char_kai_lod0.glb (5.6 wu tall, hips at ~2.8 wu) and each vehicle GLB's
// grounded target height so Kai's hips rest flush on the saddle with boots on pegs above y=0.
const VEHICLE_SEAT_SPECS: Readonly<Record<string, BikeSeatSpec>> = {
  veh_street_motorbike: { y: -0.10, z: -0.45, scale: 0.78, lean: 0.36 },
  veh_classic_motorbike: { y: -0.24, z: -0.50, scale: 0.78, lean: 0.16 },
  veh_police_harley: { y: -0.46, z: -0.62, scale: 0.78, lean: 0.08 },
  veh_nmax_scooter: { y: -0.34, z: -0.48, scale: 0.76, lean: 0.12 },
  veh_raider_moto: { y: -0.18, z: -0.48, scale: 0.78, lean: 0.24 },
  veh_tuktuk: { y: -0.18, z: 0.55, scale: 0.70, lean: 0.08, isAuto: true },
};

function poseCharacterSeatedOnVehicle(
  bones: RiggedCharacterBones,
  seat: BikeSeatSpec,
  bikeRoll: number
): void {
  const splay = seat.isAuto ? 0.10 : 0.28;
  // Legs straddling the bike fuel tank / knees bent cleanly onto pegs
  if (bones.thighL) {
    bones.thighL.rotation.x = -1.08;
    bones.thighL.rotation.z = -splay;
  }
  if (bones.thighR) {
    bones.thighR.rotation.x = -1.08;
    bones.thighR.rotation.z = splay;
  }
  if (bones.shinL) bones.shinL.rotation.x = 1.18;
  if (bones.shinR) bones.shinR.rotation.x = 1.18;
  // Slight forward crouch onto handlebars & head pitched up looking down road
  if (bones.spine) {
    bones.spine.rotation.x = seat.lean;
    bones.spine.rotation.z = bikeRoll * 0.35;
  }
  if (bones.head) {
    bones.head.rotation.x = -seat.lean * 0.65;
  }
  // Arms reaching forward to grip left/right handlebars
  if (bones.armL) {
    bones.armL.rotation.z = -1.06;
    bones.armL.rotation.x = seat.isAuto ? -0.78 : -1.02;
    bones.armL.rotation.y = 0.22;
  }
  if (bones.armR) {
    bones.armR.rotation.z = 1.06;
    bones.armR.rotation.x = seat.isAuto ? -0.78 : -1.02;
    bones.armR.rotation.y = -0.22;
  }
  if (bones.forearmL) {
    bones.forearmL.rotation.set(-0.28, 0.0, -0.08);
  }
  if (bones.forearmR) {
    bones.forearmR.rotation.set(-0.28, 0.0, 0.08);
  }
}

interface SmokePuff {
  active: boolean;
  age: number;
  maxAge: number;
  vx: number;
  vy: number;
  vz: number;
  mesh: THREE.Mesh;
}

function createContactShadow(radiusX: number, radiusZ: number): THREE.Mesh {
  const geo = new THREE.CircleGeometry(1, 18);
  geo.rotateX(-Math.PI * 0.5);
  const mat = new THREE.MeshBasicMaterial({
    color: 0x04070c,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(radiusX, 1, radiusZ);
  m.position.y = 0.08;
  return m;
}

function buildFallbackVehicleMesh(spec: ChennaiVehicleSpec): {
  group: THREE.Group;
  wheels: THREE.Mesh[];
  taillightMat: THREE.MeshStandardMaterial;
} {
  const grp = new THREE.Group();
  grp.name = `chennai_car_fallback_${spec.assetId}`;
  const wheels: THREE.Mesh[] = [];

  const bodyMat = new THREE.MeshStandardMaterial({
    color: spec.bodyColor,
    roughness: 0.34,
    metalness: 0.46,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0f1c2b,
    roughness: 0.14,
    metalness: 0.78,
  });
  const tyreMat = new THREE.MeshStandardMaterial({
    color: 0x17191d,
    roughness: 0.92,
    metalness: 0.08,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.25,
    metalness: 0.85,
  });
  const hlMat = new THREE.MeshStandardMaterial({
    color: 0xfff8dc,
    emissive: 0xffe8a3,
    emissiveIntensity: 0.95,
  });
  const tlMat = new THREE.MeshStandardMaterial({
    color: 0xff3b52,
    emissive: 0xff223d,
    emissiveIntensity: 0.8,
  });

  if (spec.kind === 'bike') {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.4, 4.6), bodyMat);
    frame.position.y = 1.6;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.5, 2.2), tyreMat);
    seat.position.set(0, 2.35, -0.3);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.25, 0.25), rimMat);
    bar.position.set(0, 2.8, 1.35);
    const wheelF = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.5, 12), tyreMat);
    wheelF.rotation.z = Math.PI * 0.5;
    wheelF.position.set(0, 0.9, 1.85);
    const wheelR = wheelF.clone();
    wheelR.position.set(0, 0.9, -1.85);
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.55, 0.3), hlMat);
    hl.position.set(0, 2.4, 2.25);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.35, 0.25), tlMat);
    tl.position.set(0, 2.2, -2.25);
    wheels.push(wheelF, wheelR);
    grp.add(frame, seat, bar, wheelF, wheelR, hl, tl);
    return { group: grp, wheels, taillightMat: tlMat };
  }

  const isAuto = spec.kind === 'auto';
  const w = isAuto ? 3.8 : 5.2;
  const l = isAuto ? 7.2 : 11.4;
  const h = isAuto ? 1.9 : 1.7;

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), bodyMat);
  chassis.position.y = 0.8 + h * 0.5;
  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.88, isAuto ? 2.1 : 1.5, isAuto ? l * 0.72 : l * 0.52),
    isAuto ? new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.55 }) : glassMat
  );
  cabin.position.set(0, chassis.position.y + h * 0.5 + (isAuto ? 0.95 : 0.7), isAuto ? -0.4 : -0.45);
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.86, 0.25, isAuto ? l * 0.74 : l * 0.44),
    isAuto ? new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.42 }) : bodyMat
  );
  roof.position.set(0, cabin.position.y + (isAuto ? 1.1 : 0.8), cabin.position.z);

  const hl = new THREE.Mesh(new THREE.BoxGeometry(w * 0.76, 0.45, 0.3), hlMat);
  hl.position.set(0, chassis.position.y + 0.1, l * 0.5);
  const tl = new THREE.Mesh(new THREE.BoxGeometry(w * 0.76, 0.42, 0.3), tlMat);
  tl.position.set(0, chassis.position.y + 0.1, -l * 0.5);

  const wheelGeo = new THREE.CylinderGeometry(0.85, 0.85, 0.65, 12);
  wheelGeo.rotateZ(Math.PI * 0.5);
  const hubGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.72, 8);
  hubGeo.rotateZ(Math.PI * 0.5);
  const wheelCoords: Array<[number, number]> = isAuto
    ? [
        [0, l * 0.34],
        [-w * 0.49, -l * 0.3],
        [w * 0.49, -l * 0.3],
      ]
    : [
        [-w * 0.49, l * 0.3],
        [w * 0.49, l * 0.3],
        [-w * 0.49, -l * 0.3],
        [w * 0.49, -l * 0.3],
      ];
  grp.add(chassis, cabin, roof, hl, tl);
  for (const [wx, wz] of wheelCoords) {
    const wh = new THREE.Mesh(wheelGeo, tyreMat);
    wh.position.set(wx, 0.85, wz);
    const hub = new THREE.Mesh(hubGeo, rimMat);
    wh.add(hub);
    wheels.push(wh);
    grp.add(wh);
  }

  if (spec.kind === 'police') {
    const barRed = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.42, 0.7),
      new THREE.MeshBasicMaterial({ color: 0xff2b4f })
    );
    barRed.position.set(-0.65, roof.position.y + 0.34, 0.2);
    const barBlue = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.42, 0.7),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    barBlue.position.set(0.65, roof.position.y + 0.34, 0.2);
    grp.add(barRed, barBlue);
  }
  return { group: grp, wheels, taillightMat: tlMat };
}

function buildPlayableKaiFallback(): {
  group: THREE.Group;
  contactShadow: THREE.Mesh;
  fallbackBody: THREE.Group;
  legL: THREE.Mesh;
  legR: THREE.Mesh;
  armL: THREE.Mesh;
  armR: THREE.Mesh;
} {
  const grp = new THREE.Group();
  grp.name = 'chennai_playable_kai';
  const contactShadow = createContactShadow(1.45, 1.45);
  grp.add(contactShadow);
  const fallbackBody = new THREE.Group();
  grp.add(fallbackBody);

  const skinMat = new THREE.MeshStandardMaterial({ color: 0x8d5524, roughness: 0.72 });
  const jacketMat = new THREE.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.56, metalness: 0.14 });
  const innerMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.78 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.82 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.48 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.88 });
  const packMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.74 });

  const legGeo = new THREE.BoxGeometry(0.58, 1.9, 0.58);
  legGeo.translate(0, -0.95, 0);
  const shoeGeo = new THREE.BoxGeometry(0.62, 0.36, 0.92);
  shoeGeo.translate(0, -1.85, 0.16);
  const legL = new THREE.Mesh(legGeo, pantsMat);
  legL.add(new THREE.Mesh(shoeGeo, shoeMat));
  legL.position.set(-0.4, 2.02, 0);
  const legR = new THREE.Mesh(legGeo, pantsMat);
  legR.add(new THREE.Mesh(shoeGeo, shoeMat));
  legR.position.set(0.4, 2.02, 0);

  const belt = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.25, 0.9), shoeMat);
  belt.position.set(0, 2.12, 0);
  const torso = new THREE.Mesh(new THREE.BoxGeometry(1.66, 2.0, 0.86), jacketMat);
  torso.position.set(0, 3.12, 0);
  const tee = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.5, 0.9), innerMat);
  tee.position.set(0, 3.18, 0.02);
  const backpack = new THREE.Mesh(new THREE.BoxGeometry(1.22, 1.48, 0.52), packMat);
  backpack.position.set(0, 3.2, -0.62);

  const armGeo = new THREE.BoxGeometry(0.46, 1.72, 0.46);
  armGeo.translate(0, -0.78, 0);
  const armL = new THREE.Mesh(armGeo, jacketMat);
  armL.position.set(-1.08, 3.92, 0);
  const armR = new THREE.Mesh(armGeo, jacketMat);
  armR.position.set(1.08, 3.92, 0);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.98, 0.98), skinMat);
  head.position.set(0, 4.66, 0);
  const shades = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.22, 0.14), shoeMat);
  shades.position.set(0, 4.72, 0.5);
  const hair = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.36, 1.08), hairMat);
  hair.position.set(0, 5.18, -0.02);

  fallbackBody.add(legL, legR, belt, torso, tee, backpack, armL, armR, head, shades, hair);
  return { group: grp, contactShadow, fallbackBody, legL, legR, armL, armR };
}

function buildPedestrianNpc(id: string, colorHex: number, isPoliceOfficer = false): PedestrianNpc {
  const grp = new THREE.Group();
  grp.add(createContactShadow(1.15, 1.15));
  const fallbackBody = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.78 });
  const clothMat = new THREE.MeshStandardMaterial({ color: isPoliceOfficer ? 0x9c8256 : colorHex, roughness: 0.72 });
  const bottomMat = new THREE.MeshStandardMaterial({ color: isPoliceOfficer ? 0x5c4b30 : 0x1e293b, roughness: 0.85 });
  const legGeo = new THREE.BoxGeometry(0.48, 1.7, 0.48);
  legGeo.translate(0, -0.85, 0);
  const legL = new THREE.Mesh(legGeo, bottomMat);
  legL.position.set(-0.32, 1.75, 0);
  const legR = new THREE.Mesh(legGeo, bottomMat);
  legR.position.set(0.32, 1.75, 0);
  const torso = new THREE.Mesh(new THREE.BoxGeometry(1.38, 1.78, 0.72), clothMat);
  torso.position.set(0, 2.65, 0);
  const armGeo = new THREE.BoxGeometry(0.38, 1.45, 0.38);
  armGeo.translate(0, -0.66, 0);
  const armL = new THREE.Mesh(armGeo, clothMat);
  armL.position.set(-0.9, 3.35, 0);
  const armR = new THREE.Mesh(armGeo, clothMat);
  armR.position.set(0.9, 3.35, 0);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.84, 0.84), skinMat);
  head.position.set(0, 4.02, 0);
  fallbackBody.add(legL, legR, torso, armL, armR, head);
  grp.add(fallbackBody);

  // Monsoon rain umbrella (toggled visible during drizzle / heavy_monsoon)
  const umbrella = new THREE.Group();
  const canopyMat = new THREE.MeshStandardMaterial({
    color: isPoliceOfficer ? 0x1e293b : colorHex,
    roughness: 0.45,
    side: THREE.DoubleSide,
  });
  const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.55, 0.65, 8, 1, true), canopyMat);
  canopy.position.set(0.2, 5.25, 0.15);
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.05, 2.0, 6),
    new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.5, roughness: 0.4 })
  );
  shaft.position.set(0.2, 4.3, 0.15);
  umbrella.add(canopy, shaft);
  umbrella.visible = false;
  grp.add(umbrella);

  return {
    id,
    x: 0,
    y: CHENNAI_LAYER_Y.sidewalkSurface,
    z: 0,
    yaw: 0,
    speed: 6,
    phase: 0,
    walkTimer: 2,
    isPoliceOfficer,
    policeGlbMounted: false,
    citizenGlbMounted: false,
    group: grp,
    fallbackBody,
    umbrella,
    legL,
    legR,
    armL,
    armR,
  };
}

/** Pure physics helper exported for Vitest unit tests. */
export function stepVehicleSpeedAndYaw(params: {
  speed: number;
  yaw: number;
  throttle: number;
  steer: number;
  boost: boolean;
  handbrake: boolean;
  maxSpeed: number;
  accel: number;
  turnRate: number;
  dt: number;
}): { speed: number; yaw: number } {
  const { speed, yaw, throttle, steer, boost, handbrake, maxSpeed, accel, turnRate, dt } = params;
  const top = boost ? maxSpeed * 1.28 : maxSpeed;
  let nextSpeed = speed;
  if (throttle > 0.05) {
    nextSpeed += throttle * accel * (boost ? 1.35 : 1.0) * dt;
  } else if (throttle < -0.05) {
    nextSpeed += throttle * accel * 0.9 * dt;
  } else {
    const drag = Math.exp(-2.6 * dt);
    nextSpeed *= drag;
    if (Math.abs(nextSpeed) < 0.25) nextSpeed = 0;
  }
  if (handbrake) {
    nextSpeed *= Math.exp(-4.5 * dt);
  }
  nextSpeed = Math.max(-top * 0.42, Math.min(top, nextSpeed));

  let nextYaw = yaw;
  const speedRatio = Math.min(1, Math.abs(nextSpeed) / 14);
  if (speedRatio > 0.02 && Math.abs(steer) > 0.02) {
    const dirSign = nextSpeed >= 0 ? 1 : -1;
    const driftBonus = handbrake ? 1.48 : 1.0;
    nextYaw += steer * turnRate * speedRatio * dirSign * driftBonus * dt;
  }
  return { speed: nextSpeed, yaw: nextYaw };
}

export class ChennaiPlayableController {
  public readonly group = new THREE.Group();
  private readonly vehiclesGroup = new THREE.Group();
  private readonly pedsGroup = new THREE.Group();
  private readonly fxGroup = new THREE.Group();
  private readonly playerBuilt = buildPlayableKaiFallback();
  private readonly vehicles: DrivableVehicleInstance[] = [];
  private readonly pedestrians: PedestrianNpc[] = [];
  private readonly smokePuffs: SmokePuff[] = [];
  private readonly waypointBeacon: THREE.Group;
  private readonly hornRing: THREE.Mesh;

  private macro: ChennaiMacroLayerController | null = null;
  private registry: ModelRegistry | null = null;
  private initializedSpawn = false;
  private nextVehId = 1;
  private smokeTimer = 0;
  private wheelSpinAngle = 0;

  // Player state (in Real Chennai macro coordinates, 1.35 wu/m)
  public x = 7_090;
  public z = 1_820;
  public y: number = CHENNAI_LAYER_Y.arterialRoad;
  public yaw = 0;
  public speed = 0;
  public activeVehicleId: number | null = null;
  public walkPhase = 0;
  public overview = false;
  public streetName = 'Kamarajar Salai';
  public areaLabel = 'Marina Beach';
  private hornPulse = 0;
  private waypoint: { x: number; z: number } | null = null;
  private readonly pedGrid = new SpatialHashGrid<{ id: string; x: number; y: number; w: number; h: number; idx: number }>(64);
  private readonly serviceWorldPois = CHENNAI_SERVICE_POIS.map((sp) => {
    const m = chennaiLatLonToMacroWorld(sp.lat, sp.lon);
    return { ...sp, x: m.x, z: m.z };
  });
  private playerGlbMounted = false;
  private playerGlbWrapper: THREE.Object3D | null = null;
  private playerRigBones: RiggedCharacterBones | null = null;
  private readonly serviceMarkersGroup = new THREE.Group();
  private serviceMarkersBuilt = false;
  private isRaining = false;
  private resprayIdx = 0;
  private lastSpawnCenterX = Number.NaN;
  private lastSpawnCenterZ = Number.NaN;

  constructor(scene: THREE.Scene) {
    this.group.name = 'chennai_playable_entities';
    const start = chennaiLatLonToMacroWorld(
      REAL_CHENNAI_POIS.marinaBeach.lat,
      REAL_CHENNAI_POIS.marinaBeach.lon
    );
    this.x = start.x;
    this.z = start.z;

    this.vehiclesGroup.name = 'chennai_drivable_vehicles';
    this.pedsGroup.name = 'chennai_walking_pedestrians';
    this.fxGroup.name = 'chennai_playable_fx';
    this.group.add(this.vehiclesGroup, this.pedsGroup, this.fxGroup, this.playerBuilt.group);

    // Pooled walking Chennai pedestrians + 6 uniformed patrol officers (upgraded by char_police_fuse GLB)
    const pedPalette = [0xf59e0b, 0xec4899, 0x14b8a6, 0xe11d48, 0x3b82f6, 0x84cc16, 0xf97316, 0xa855f7];
    for (let i = 0; i < 24; i++) {
      const isPoliceOfficer = i % 4 === 0;
      const ped = buildPedestrianNpc(`ped_${i}`, pedPalette[i % pedPalette.length], isPoliceOfficer);
      ped.group.visible = false;
      this.pedestrians.push(ped);
      this.pedsGroup.add(ped.group);
    }

    // Pooled drift tire smoke puffs (zero GC during gameplay)
    const puffGeo = new THREE.SphereGeometry(1.1, 7, 6);
    for (let i = 0; i < 16; i++) {
      const puffMat = new THREE.MeshBasicMaterial({
        color: 0xe2e8f0,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(puffGeo, puffMat);
      mesh.visible = false;
      this.fxGroup.add(mesh);
      this.smokePuffs.push({ active: false, age: 0, maxAge: 0.55, vx: 0, vy: 2.8, vz: 0, mesh });
    }

    // Expanding golden horn ring wave around player/vehicle
    const hornGeo = new THREE.RingGeometry(2.6, 3.6, 28);
    hornGeo.rotateX(-Math.PI / 2);
    const hornMat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.hornRing = new THREE.Mesh(hornGeo, hornMat);
    this.hornRing.visible = false;
    this.fxGroup.add(this.hornRing);

    // Tall glowing GPS waypoint beam visible across Chennai streets
    this.waypointBeacon = new THREE.Group();
    const beamGeo = new THREE.CylinderGeometry(3.2, 6.2, 220, 12, 1, true);
    beamGeo.translate(0, 110, 0);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0.3,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const ringGeo = new THREE.RingGeometry(8, 12, 24);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.waypointBeacon.add(new THREE.Mesh(beamGeo, beamMat), new THREE.Mesh(ringGeo, ringMat));
    this.waypointBeacon.visible = false;
    this.group.add(this.waypointBeacon);

    scene.add(this.group);
  }

  public attachWorld(macro: ChennaiMacroLayerController, registry: ModelRegistry): void {
    this.macro = macro;
    this.registry = registry;
    this.ensureServiceWorldMarkers();
    if (!this.initializedSpawn) {
      this.initializedSpawn = true;
      this.teleportTo(this.x, this.z, true);
    } else {
      this.upgradeVehicleGlbs();
      this.upgradePlayerGlb();
      this.upgradePoliceOfficerGlbs();
      this.upgradeCitizenGlbs();
    }
  }

  private ensureServiceWorldMarkers(): void {
    if (this.serviceMarkersBuilt || !this.macro) return;
    this.serviceMarkersBuilt = true;
    this.serviceMarkersGroup.name = 'chennai_service_world_markers';
    for (const sp of this.serviceWorldPois) {
      const road = this.macro.findNearestRoadPoint(sp.x, sp.z, 260);
      // Place compact grounded ring marker cleanly off the player spawn lane so camera never clips inside it
      const rx = Math.cos(road.yaw);
      const rz = -Math.sin(road.yaw);
      const fx = Math.sin(road.yaw);
      const fz = Math.cos(road.yaw);
      const mx = sp.id === 'marina_safehouse' ? road.x + rx * 20 + fx * 28 : sp.x;
      const mz = sp.id === 'marina_safehouse' ? road.z + rz * 20 + fz * 28 : sp.z;
      const my = sp.id === 'marina_safehouse' ? road.y : this.macro.getSurfaceInfo(sp.x, sp.z).y;
      if (sp.id === 'marina_safehouse') {
        sp.x = mx;
        sp.z = mz;
      }

      const colorHex =
        sp.radarKind === 'hideout'
          ? 0x22c55e
          : sp.kind === 'garage'
          ? 0x38bdf8
          : sp.kind === 'tea_stall'
          ? 0xf59e0b
          : 0xef4444;

      const marker = new THREE.Group();
      marker.position.set(mx, my, mz);

      // Subtle GTA-style glowing ground corona ring (no giant AdditiveBlending wall obscuring the camera!)
      const ringGeo = new THREE.RingGeometry(2.6, 3.6, 28);
      ringGeo.rotateX(-Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.y = 0.28;
      marker.add(ring);

      const postGeo = new THREE.CylinderGeometry(0.18, 0.22, 4.4, 8);
      postGeo.translate(0, 2.2, 0);
      const postMat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.5,
        metalness: 0.65,
      });
      marker.add(new THREE.Mesh(postGeo, postMat));

      const capGeo = new THREE.OctahedronGeometry(0.85, 0);
      const capMat = new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: colorHex,
        emissiveIntensity: 0.75,
        roughness: 0.25,
        metalness: 0.35,
      });
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.y = 5.4;
      marker.add(cap);

      this.serviceMarkersGroup.add(marker);
    }
    this.group.add(this.serviceMarkersGroup);
  }

  public onAssetLoaded(assetId: string): void {
    if (assetId === 'char_kai') {
      this.upgradePlayerGlb();
      return;
    }
    if (assetId === 'char_police_fuse') {
      this.upgradePoliceOfficerGlbs();
      return;
    }
    if (assetId === 'char_madras_citizen' || assetId === 'char_citizen_b') {
      this.upgradeCitizenGlbs(assetId);
      return;
    }
    if (assetId === 'veh_attack_heli' || assetId === 'veh_aeroplane') {
      this.upgradeAircraftGlbs(assetId);
      return;
    }
    if (!assetId.startsWith('veh_')) return;
    this.upgradeVehicleGlbs(assetId);
  }

  private upgradeAircraftGlbs(filterAssetId?: string): void {
    if (!this.registry) return;
    for (const v of this.vehicles) {
      if (v.glbMounted) continue;
      if (v.spec.kind !== 'helicopter' && v.spec.kind !== 'aeroplane') continue;
      if (filterAssetId && filterAssetId !== v.spec.assetId) continue;
      const glb = instantiateGroundedGlb(
        this.registry,
        v.spec.assetId,
        v.spec.targetHeightWu,
        v.spec.maxFootprintWu,
        { blendMode: 'vehicle', castShadow: true }
      );
      if (!glb) continue;
      const bound = bindAircraftGlbRotors(glb);
      v.fallbackGroup.visible = false;
      v.group.add(glb);
      if (bound.mainRotor) v.mainRotor = bound.mainRotor;
      if (bound.tailRotor) v.tailRotor = bound.tailRotor;
      if (bound.propeller) v.propeller = bound.propeller;
      v.glbMounted = true;
    }
  }

  public setRaining(raining: boolean): void {
    if (this.isRaining === raining) return;
    this.isRaining = raining;
    for (const p of this.pedestrians) {
      p.umbrella.visible = raining;
    }
  }

  private upgradePlayerGlb(): void {
    if (!this.registry || this.playerGlbMounted) return;
    const glb = instantiateGroundedGlb(this.registry, 'char_kai', 5.6, 5.8, {
      blendMode: 'character',
      castShadow: true,
    });
    if (!glb) return;
    let meshCount = 0;
    glb.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        meshCount++;
        m.visible = true;
        m.frustumCulled = false;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          if (mat && !mat.transparent) {
            mat.depthWrite = true;
            mat.side = THREE.DoubleSide;
          }
        }
      }
    });
    if (meshCount === 0) return;
    glb.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(glb);
    const size = new THREE.Vector3();
    bounds.getSize(size);
    if (bounds.isEmpty() || !Number.isFinite(size.y) || size.y < 1.0) return;
    this.playerBuilt.fallbackBody.visible = false;
    this.playerGlbWrapper = glb;
    this.playerRigBones = bindAndRelaxCharacterRig(glb);
    this.playerBuilt.group.add(glb);
    this.playerGlbMounted = true;
  }

  private upgradeVehicleGlbs(filterAssetId?: string): void {
    if (!this.registry) return;
    for (const v of this.vehicles) {
      if (v.glbMounted) continue;
      if (filterAssetId && filterAssetId !== v.spec.assetId) continue;
      const glb = instantiateGroundedGlb(
        this.registry,
        v.spec.assetId,
        v.spec.targetHeightWu,
        v.spec.maxFootprintWu,
        {
          blendMode: 'vehicle',
          // Keep intact LOD0 on hero Porsche 992 (its LOD1 decimation left rear-bumper gaps)
          preferLighterLod: v.spec.assetId !== 'veh_porsche_992',
          castShadow: true,
        }
      );
      if (!glb) continue;
      let meshCount = 0;
      glb.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) meshCount++;
      });
      if (meshCount === 0) continue;
      v.fallbackGroup.visible = false;
      v.group.add(glb);
      v.glbMounted = true;
    }
  }

  private upgradePoliceOfficerGlbs(): void {
    if (!this.registry) return;
    for (const p of this.pedestrians) {
      if (!p.isPoliceOfficer || p.policeGlbMounted) continue;
      const glb = instantiateGroundedGlb(this.registry, 'char_police_fuse', 5.0, 5.2, {
        blendMode: 'character',
        castShadow: true,
      });
      if (!glb) break;
      p.fallbackBody.visible = false;
      p.glbWrapper = glb;
      p.rigBones = bindAndRelaxCharacterRig(glb);
      p.group.add(glb);
      p.policeGlbMounted = true;
    }
  }

  private upgradeCitizenGlbs(filterAssetId?: string): void {
    if (!this.registry) return;
    for (let i = 0; i < this.pedestrians.length; i++) {
      const p = this.pedestrians[i];
      if (p.isPoliceOfficer || p.citizenGlbMounted) continue;
      const assetId = i % 2 === 0 ? 'char_madras_citizen' : 'char_citizen_b';
      if (filterAssetId && filterAssetId !== assetId) continue;
      const glb = instantiateGroundedGlb(this.registry, assetId, 4.85, 5.0, {
        blendMode: 'character',
        castShadow: true,
      });
      if (!glb) continue;
      p.fallbackBody.visible = false;
      p.glbWrapper = glb;
      p.rigBones = bindAndRelaxCharacterRig(glb);
      p.group.add(glb);
      p.citizenGlbMounted = true;
    }
  }

  public triggerNearbyService(radius = 28): ChennaiServiceResult | null {
    let best: (typeof this.serviceWorldPois)[number] | null = null;
    let bestDist = radius;
    for (const sp of this.serviceWorldPois) {
      const d = Math.hypot(sp.x - this.x, sp.z - this.z);
      if (d <= bestDist) {
        bestDist = d;
        best = sp;
      }
    }
    if (!best) return null;

    if (best.kind === 'garage') {
      const activeVeh =
        this.activeVehicleId !== null
          ? this.vehicles.find((v) => v.id === this.activeVehicleId) ?? null
          : null;
      if (activeVeh) {
        activeVeh.hp = 100;
        const paint = RESPRAY_COLORS[this.resprayIdx % RESPRAY_COLORS.length];
        this.resprayIdx++;
        activeVeh.fallbackGroup.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (!m.isMesh) return;
          const mat = m.material as THREE.MeshStandardMaterial;
          if (mat && mat.color && !mat.transparent && mat.roughness < 0.65 && mat.metalness > 0.05) {
            mat.color.setHex(paint);
          }
        });
        return {
          kind: 'garage',
          label: best.label,
          message: `${best.label}: ${activeVeh.spec.displayName} repaired & resprayed!`,
          repairedVehicle: true,
        };
      }
      return {
        kind: 'garage',
        label: best.label,
        message: `${best.label}: Drive a vehicle inside to repair & respray`,
        repairedVehicle: false,
      };
    }

    if (best.kind === 'safehouse') {
      return {
        kind: 'safehouse',
        label: best.label,
        message: `${best.label}: Rested, saved & wanted heat cleared`,
      };
    }
    if (best.kind === 'tea_stall') {
      return {
        kind: 'tea_stall',
        label: best.label,
        message: `${best.label}: Hot filter chai · Health & stamina restored`,
      };
    }
    return {
      kind: 'arms',
      label: best.label,
      message: `${best.label}: Magazines & reserve ammo topped up`,
    };
  }

  public setWaypoint(pt: { x: number; z: number } | null): void {
    this.waypoint = pt;
    this.waypointBeacon.visible = Boolean(pt);
    if (pt) {
      const s = this.macro?.getSurfaceInfo(pt.x, pt.z);
      this.waypointBeacon.position.set(pt.x, s ? s.y : 2, pt.z);
    }
  }

  public spawnVehiclesAround(centerX: number, centerZ: number, forceReset = false): void {
    if (!this.macro) return;
    if (
      !forceReset &&
      Number.isFinite(this.lastSpawnCenterX) &&
      Math.hypot(centerX - this.lastSpawnCenterX, centerZ - this.lastSpawnCenterZ) < 620
    ) {
      return;
    }
    this.lastSpawnCenterX = centerX;
    this.lastSpawnCenterZ = centerZ;

    // Keep player's current vehicle if seated; recycle distant unseated cars
    for (let i = this.vehicles.length - 1; i >= 0; i--) {
      const v = this.vehicles[i];
      if (v.id === this.activeVehicleId) continue;
      if (forceReset || Math.hypot(v.x - centerX, v.z - centerZ) > 950) {
        this.vehiclesGroup.remove(v.group);
        this.vehicles.splice(i, 1);
      }
    }

    const desired = 18;
    const needed = desired - this.vehicles.length;
    if (needed <= 0) return;

    const slots = this.macro.getRoadSpawnSlots(centerX, centerZ, needed, 520);
    // Guarantee 4 iconic hero GLB vehicles + 1 motorbike parked visibly AHEAD along the direction Kai faces (north-facing!)
    {
      const near = this.macro.findNearestRoadPoint(centerX, centerZ, 1400, 'arterial');
      const faceYaw = Math.cos(near.yaw) > 0 ? near.yaw + Math.PI : near.yaw;
      const fx = Math.sin(faceYaw);
      const fz = Math.cos(faceYaw);
      const rx = -fz;
      const rz = fx;
      const heroOffsets: Array<{ fwd: number; lat: number; rev: boolean }> = [
        { fwd: 18, lat: -8.5, rev: false },
        { fwd: 48, lat: 8.5, rev: false },
        { fwd: 68, lat: -8.5, rev: false },
        { fwd: 92, lat: 8.5, rev: false },
        { fwd: 26, lat: 8.5, rev: false },
      ];
      for (let k = heroOffsets.length - 1; k >= 0; k--) {
        const ho = heroOffsets[k];
        slots.unshift({
          x: near.x + fx * ho.fwd + rx * ho.lat,
          z: near.z + fz * ho.fwd + rz * ho.lat,
          y: near.y,
          yaw: faceYaw + (ho.rev ? Math.PI : 0),
          roadName: near.roadName,
          roadClass: near.roadClass,
        });
      }
    }

    const HERO_FIRST_ASSETS = [
      'veh_porsche_992',
      'veh_police_cruiser',
      'veh_tuktuk',
      'veh_alfa_stradale',
      'veh_street_motorbike',
    ];
    for (let i = 0; i < slots.length && this.vehicles.length < desired; i++) {
      const s = slots[i];
      if (this.vehicles.some((v) => Math.hypot(v.x - s.x, v.z - s.z) < 18)) continue;
      const heroId = i < HERO_FIRST_ASSETS.length ? HERO_FIRST_ASSETS[i] : null;
      const spec =
        (heroId ? CHENNAI_DRIVABLE_CATALOG.find((c) => c.assetId === heroId) : undefined) ??
        CHENNAI_DRIVABLE_CATALOG[(this.nextVehId + i) % CHENNAI_DRIVABLE_CATALOG.length];
      const grp = new THREE.Group();
      // Always mount the grounded contact shadow on the outer group so GLB cars keep their shadow!
      const shadowRx = spec.kind === 'bike' ? 1.6 : spec.kind === 'auto' ? 2.5 : 3.5;
      const shadowRz = spec.kind === 'bike' ? 3.6 : spec.kind === 'auto' ? 4.2 : 6.6;
      grp.add(createContactShadow(shadowRx, shadowRz));
      // Subtle grounded headlight light-pool cone projecting ahead on wet Chennai asphalt
      const beamW = spec.kind === 'bike' ? 2.4 : spec.kind === 'auto' ? 3.6 : 5.4;
      const beamL = spec.kind === 'bike' ? 11 : 15;
      const beamGeo = new THREE.PlaneGeometry(beamW, beamL);
      beamGeo.rotateX(-Math.PI / 2);
      const beamMat = new THREE.MeshBasicMaterial({
        color: spec.kind === 'police' ? 0xdbeafe : 0xfff3c4,
        transparent: true,
        opacity: spec.kind === 'bike' ? 0.07 : 0.11,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const beamMesh = new THREE.Mesh(beamGeo, beamMat);
      beamMesh.position.set(0, 0.14, shadowRz + beamL * 0.42);
      grp.add(beamMesh);
      const built = buildFallbackVehicleMesh(spec);
      grp.add(built.group);
      grp.position.set(s.x, s.y, s.z);
      grp.rotation.y = s.yaw;
      this.vehiclesGroup.add(grp);

      const inst: DrivableVehicleInstance = {
        id: this.nextVehId++,
        spec,
        x: s.x,
        y: s.y,
        z: s.z,
        yaw: s.yaw,
        speed: 0,
        hp: 100,
        bodyPitch: 0,
        bodyRoll: 0,
        group: grp,
        fallbackGroup: built.group,
        glbMounted: false,
        wheels: built.wheels,
        taillightMat: built.taillightMat,
      };
      this.vehicles.push(inst);
    }
    this.upgradeVehicleGlbs();
    this.upgradePoliceOfficerGlbs();
    this.spawnPedestriansAround(centerX, centerZ, forceReset);
  }

  private spawnPedestriansAround(centerX: number, centerZ: number, forceReset: boolean): void {
    if (!this.macro) return;
    const slots = this.macro.getRoadSpawnSlots(centerX, centerZ, this.pedestrians.length, 260);
    for (let i = 0; i < this.pedestrians.length; i++) {
      const ped = this.pedestrians[i];
      const far = Math.hypot(ped.x - centerX, ped.z - centerZ) > 320;
      if (!forceReset && ped.group.visible && !far) continue;
      const slot = slots[i % Math.max(1, slots.length)];
      if (!slot) {
        ped.group.visible = false;
        continue;
      }
      const rx = Math.cos(slot.yaw);
      const rz = -Math.sin(slot.yaw);
      const side = i % 2 === 0 ? 1 : -1;
      ped.x = slot.x + rx * side * 12;
      ped.z = slot.z + rz * side * 12;
      ped.y = slot.y + 0.1;
      ped.yaw = slot.yaw + (i % 3 === 0 ? Math.PI : 0);
      ped.speed = getPedestrianWalkSpeedWu((i % 5) / 4);
      ped.phase = i * 1.1;
      ped.walkTimer = 4 + (i % 6) * 2;
      ped.group.visible = true;
    }
  }

  public teleportTo(targetX: number, targetZ: number, spawnFreshCars = true): void {
    if (this.macro) {
      const road = this.macro.findNearestRoadPoint(targetX, targetZ, 1400, 'arterial');
      // Face north (-Z) along coastal arterials so Bay of Bengal sits cleanly right (+X) and storefronts sit left (-X)
      const faceYaw = Math.cos(road.yaw) > 0 ? road.yaw + Math.PI : road.yaw;
      const rx = -Math.cos(faceYaw);
      const rz = Math.sin(faceYaw);
      // Step slightly onto the left asphalt lane only if clear of adjacent building walls (fixes Z0 wall clip).
      const candX = road.x + rx * 4.5;
      const candZ = road.z + rz * 4.5;
      const hit = this.macro.resolveBuildingCollision(candX, candZ, 2.5);
      const blockedByWall = Math.hypot(hit.x - candX, hit.z - candZ) > 0.35;
      this.x = blockedByWall ? road.x : candX;
      this.z = blockedByWall ? road.z : candZ;
      this.y = road.y;
      this.yaw = faceYaw;
      this.streetName = road.roadName || 'Chennai Road';
      // Ensure a starter hero car is parked right ahead on the exact road
      if (spawnFreshCars) {
        this.spawnVehiclesAround(road.x, road.z, true);
        if (this.activeVehicleId !== null) {
          const active = this.vehicles.find((v) => v.id === this.activeVehicleId);
          if (active) {
            active.x = road.x;
            active.z = road.z;
            active.y = road.y;
            active.yaw = road.yaw;
            active.speed = 0;
          }
        }
      }
    } else {
      this.x = targetX;
      this.z = targetZ;
    }
    this.speed = 0;
    this.areaLabel = getNearestRealChennaiArea(this.x, this.z);
    this.syncMeshes();
  }

  public toggleEnterExitVehicle(): { entered: boolean; name: string } | null {
    if (this.activeVehicleId !== null) {
      const v = this.vehicles.find((item) => item.id === this.activeVehicleId);
      if (v) {
        const isAir = v.spec.kind === 'helicopter' || v.spec.kind === 'aeroplane';
        v.speed = 0;
        const safeExit = resolveSafeVehicleExitPos({
          vehX: v.x,
          vehZ: v.z,
          vehYaw: v.yaw,
          halfWidthWu: isAir ? 5.2 : Math.max(1.4, v.spec.maxFootprintWu * 0.2),
          isBlocked: (cx, cz) => {
            if (!this.macro) return false;
            const hit = this.macro.resolveBuildingCollision(cx, cz, 1.4);
            return Math.hypot(hit.x - cx, hit.z - cz) > 0.35;
          },
        });
        this.x = safeExit.x;
        this.z = safeExit.z;
        if (isAir) {
          v.vy = 0;
          v.bodyPitch = 0;
          v.bodyRoll = 0;
          this.y = this.macro ? this.macro.getSurfaceInfo(this.x, this.z).y : CHENNAI_LAYER_Y.arterialRoad;
        } else {
          this.y = v.y;
        }
        this.yaw = v.yaw;
        this.activeVehicleId = null;
        this.speed = 0;
        return { entered: false, name: v.spec.displayName };
      }
      this.activeVehicleId = null;
      return null;
    }

    let best: DrivableVehicleInstance | null = null;
    let bestDist = 18;
    for (const v of this.vehicles) {
      const d = Math.hypot(v.x - this.x, v.z - this.z);
      if (d < bestDist) {
        bestDist = d;
        best = v;
      }
    }
    if (!best) return null;
    this.activeVehicleId = best.id;
    this.x = best.x;
    this.z = best.z;
    this.y = best.y;
    this.yaw = best.yaw;
    this.speed = best.speed;
    return { entered: true, name: best.spec.displayName };
  }

  public honk(): void {
    this.hornPulse = 0.65;
  }

  public step(dtRaw: number, input: PlayableChennaiInput, camYaw: number): void {
    const dt = Math.min(0.05, Math.max(0.001, dtRaw));
    if (this.hornPulse > 0) this.hornPulse = Math.max(0, this.hornPulse - dt);

    const activeVeh =
      this.activeVehicleId !== null
        ? this.vehicles.find((v) => v.id === this.activeVehicleId) ?? null
        : null;

    if (!this.overview) {
      if (activeVeh) {
        if (activeVeh.spec.kind === 'helicopter' || activeVeh.spec.kind === 'aeroplane') {
          const groundY = this.macro ? this.macro.getSurfaceInfo(activeVeh.x, activeVeh.z).y : CHENNAI_LAYER_Y.arterialRoad;
          const fState = {
            kind: activeVeh.spec.kind,
            x: activeVeh.x,
            y: activeVeh.y,
            z: activeVeh.z,
            yaw: activeVeh.yaw,
            speed: activeVeh.speed,
            vy: activeVeh.vy ?? 0,
            pitch: activeVeh.bodyPitch,
            roll: activeVeh.bodyRoll,
          };
          stepAircraftPhysics(fState, {
            forward: input.forward,
            backward: input.backward,
            left: input.left,
            right: input.right,
            climb: input.handbrake,
            descend: input.sprint,
            groundY,
            dt,
          });
          activeVeh.x = Math.max(-16_500, Math.min(11_500, fState.x));
          activeVeh.z = Math.max(-26_000, Math.min(24_000, fState.z));
          activeVeh.y = fState.y;
          activeVeh.yaw = fState.yaw;
          activeVeh.speed = fState.speed;
          activeVeh.vy = fState.vy;
          activeVeh.bodyPitch = fState.pitch;
          activeVeh.bodyRoll = fState.roll;
          if (activeVeh.mainRotor) activeVeh.mainRotor.rotation.y += dt * 22;
          if (activeVeh.tailRotor) activeVeh.tailRotor.rotation.x += dt * 28;
          if (activeVeh.propeller) {
            activeVeh.propeller.rotation.z += dt * (8 + Math.abs(activeVeh.speed) * 0.25);
          }
          if (activeVeh.strobeMat) {
            activeVeh.strobeMat.emissiveIntensity = Math.sin(performance.now() * 0.01) > 0.65 ? 3.2 : 0.25;
          }
          if (this.macro) {
            const surf = this.macro.getSurfaceInfo(activeVeh.x, activeVeh.z);
            if (surf.roadName) this.streetName = surf.roadName;
          }
          this.x = activeVeh.x;
          this.y = activeVeh.y;
          this.z = activeVeh.z;
          this.yaw = activeVeh.yaw;
          this.speed = activeVeh.speed;
        } else {
        const throttle =
          (input.forward ? 1 : 0) -
          (input.backward ? 1 : 0) +
          (typeof input.stickY === 'number' ? -input.stickY : 0);
        const steer =
          (input.left ? 1 : 0) -
          (input.right ? 1 : 0) +
          (typeof input.stickX === 'number' ? -input.stickX : 0);

        const next = stepVehicleSpeedAndYaw({
          speed: activeVeh.speed,
          yaw: activeVeh.yaw,
          throttle: Math.max(-1, Math.min(1, throttle)),
          steer: Math.max(-1, Math.min(1, steer)),
          boost: input.sprint,
          handbrake: input.handbrake,
          maxSpeed: activeVeh.spec.maxSpeedWu,
          accel: activeVeh.spec.accelWu,
          turnRate: activeVeh.spec.turnRate,
          dt,
        });
        const prevSpeed = activeVeh.speed;
        activeVeh.speed = next.speed;
        activeVeh.yaw = next.yaw;

        const nx = activeVeh.x + Math.sin(activeVeh.yaw) * activeVeh.speed * dt;
        const nz = activeVeh.z + Math.cos(activeVeh.yaw) * activeVeh.speed * dt;

        // Building & live ambient traffic collision response
        if (this.macro) {
          const rad = activeVeh.spec.kind === 'bike' ? 2.4 : 4.2;
          const bHit = this.macro.resolveBuildingCollision(nx, nz, rad);
          const tHit = this.macro.resolveTrafficCollision(bHit.x, bHit.z, rad);
          activeVeh.x = tHit.x;
          activeVeh.z = tHit.z;
          if ((bHit.collided || tHit.collided) && Math.abs(activeVeh.speed) > 18) {
            activeVeh.speed *= 0.42;
            activeVeh.hp = Math.max(0, activeVeh.hp - (bHit.collided ? 6 : 2));
          }
          // Engine smoke when critically damaged; wreck & eject at 0 HP
          if (activeVeh.hp <= 30 && activeVeh.hp > 0) {
            this.smokeTimer -= dt * 1.4;
            if (this.smokeTimer <= 0) {
              this.smokeTimer = 0.08;
              const puff = this.smokePuffs.find((p) => !p.active);
              if (puff) {
                puff.active = true;
                puff.age = 0;
                puff.maxAge = 0.7;
                puff.vx = (Math.random() - 0.5) * 3;
                puff.vy = 3.6 + Math.random() * 1.8;
                puff.vz = (Math.random() - 0.5) * 3;
                puff.mesh.position.set(
                  activeVeh.x + Math.sin(activeVeh.yaw) * 3.8,
                  activeVeh.y + 1.8,
                  activeVeh.z + Math.cos(activeVeh.yaw) * 3.8
                );
                puff.mesh.scale.setScalar(0.9);
                puff.mesh.visible = true;
              }
            }
          }
          if (activeVeh.hp <= 0) {
            const rx = Math.cos(activeVeh.yaw);
            const rz = -Math.sin(activeVeh.yaw);
            this.x = activeVeh.x + rx * 5.6;
            this.z = activeVeh.z + rz * 5.6;
            this.y = activeVeh.y;
            activeVeh.speed = 0;
            activeVeh.hp = 100; // Respawn fresh vehicle hull after clearing wreck beat
            this.activeVehicleId = null;
            this.speed = 0;
          }
          const surf = this.macro.getSurfaceInfo(activeVeh.x, activeVeh.z);
          activeVeh.y = surf.y;
          if (surf.roadName) this.streetName = surf.roadName;
        } else {
          activeVeh.x = nx;
          activeVeh.z = nz;
        }

        // Spin wheels, smooth spring-like chassis squat/dive/roll, & brighten brake lights
        const speedDelta = activeVeh.speed - prevSpeed;
        const accelFactor = Math.max(-1, Math.min(1, speedDelta / Math.max(0.01, activeVeh.spec.accelWu * dt)));
        const targetPitch = input.handbrake ? 0.045 : -accelFactor * (activeVeh.spec.kind === 'bike' ? 0.05 : 0.032);
        const speedNorm = Math.min(1, Math.abs(activeVeh.speed) / Math.max(1, activeVeh.spec.maxSpeedWu));
        const targetRoll = steer * speedNorm * (activeVeh.spec.kind === 'bike' ? -0.22 : 0.055);
        const damp = 1 - Math.exp(-9 * dt);
        activeVeh.bodyPitch += (targetPitch - activeVeh.bodyPitch) * damp;
        activeVeh.bodyRoll += (targetRoll - activeVeh.bodyRoll) * damp;

        this.wheelSpinAngle += (activeVeh.speed * dt) / 0.85;
        for (let wi = 0; wi < activeVeh.wheels.length; wi++) {
          activeVeh.wheels[wi].rotation.x = this.wheelSpinAngle;
        }
        if (activeVeh.taillightMat) {
          activeVeh.taillightMat.emissiveIntensity =
            input.handbrake || input.backward ? 2.2 : 0.72;
        }

        // Emit drift smoke puffs when handbraking at speed
        if (input.handbrake && Math.abs(activeVeh.speed) > 22) {
          this.smokeTimer -= dt;
          if (this.smokeTimer <= 0) {
            this.smokeTimer = 0.06;
            const puff = this.smokePuffs.find((p) => !p.active);
            if (puff) {
              puff.active = true;
              puff.age = 0;
              puff.maxAge = 0.55;
              puff.vx = (Math.random() - 0.5) * 4;
              puff.vy = 2.6 + Math.random() * 1.5;
              puff.vz = (Math.random() - 0.5) * 4;
              puff.mesh.position.set(
                activeVeh.x - Math.sin(activeVeh.yaw) * 4.2,
                activeVeh.y + 0.65,
                activeVeh.z - Math.cos(activeVeh.yaw) * 4.2
              );
              puff.mesh.scale.setScalar(0.7);
              puff.mesh.visible = true;
            }
          }
        }

        // Gentle boundary clamp so player stays inside Chennai coast & limits
        activeVeh.x = Math.max(-16_500, Math.min(11_500, activeVeh.x));
        activeVeh.z = Math.max(-26_000, Math.min(24_000, activeVeh.z));

        this.x = activeVeh.x;
        this.y = activeVeh.y;
        this.z = activeVeh.z;
        this.yaw = activeVeh.yaw;
        this.speed = activeVeh.speed;
        }
      } else {
        // Exact camera-relative on-foot movement matching ThreeRenderer chase eye vector:
        // Camera looks along (+sin(camYaw), +cos(camYaw)); right = forward x up = (-cos(camYaw), +sin(camYaw))
        const moveFwd =
          (input.forward ? 1 : 0) -
          (input.backward ? 1 : 0) +
          (typeof input.stickY === 'number' ? -input.stickY : 0);
        const moveRight =
          (input.right ? 1 : 0) -
          (input.left ? 1 : 0) +
          (typeof input.stickX === 'number' ? input.stickX : 0);

        const mag = Math.hypot(moveFwd, moveRight);
        if (mag > 0.05) {
          const nf = moveFwd / Math.max(1, mag);
          const nr = moveRight / Math.max(1, mag);
          const fx = Math.sin(camYaw);
          const fz = Math.cos(camYaw);
          const rx = -Math.cos(camYaw);
          const rz = Math.sin(camYaw);
          const dirX = fx * nf + rx * nr;
          const dirZ = fz * nf + rz * nr;
          const moveSpeed = metersToWu(
            input.sprint ? HUMAN_REFERENCES.sprintSpeedMps.value : HUMAN_REFERENCES.jogSpeedMps.value,
            MACRO_WU_PER_METER
          );
          const nx = this.x + dirX * moveSpeed * dt;
          const nz = this.z + dirZ * moveSpeed * dt;
          if (this.macro) {
            const bHit = this.macro.resolveBuildingCollision(nx, nz, 1.8);
            const tHit = this.macro.resolveTrafficCollision(bHit.x, bHit.z, 1.8);
            this.x = tHit.x;
            this.z = tHit.z;
            const surf = this.macro.getSurfaceInfo(this.x, this.z);
            const vert = stepHumanVertical(
              { yM: this.y / MACRO_WU_PER_METER, vyMps: 0, grounded: true },
              surf.y / MACRO_WU_PER_METER,
              dt,
              false
            );
            this.y = vert.yM * MACRO_WU_PER_METER;
            if (surf.roadName) this.streetName = surf.roadName;
          } else {
            this.x = nx;
            this.z = nz;
          }
          this.x = Math.max(-16_500, Math.min(11_500, this.x));
          this.z = Math.max(-26_000, Math.min(24_000, this.z));

          const targetYaw = Math.atan2(dirX, dirZ);
          let diff = targetYaw - this.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          this.yaw += diff * Math.min(1, dt * 12);
          this.speed = moveSpeed;
          this.walkPhase += dt * (input.sprint ? 12 : 8.5);
        } else {
          this.speed = 0;
        }
      }
      this.areaLabel = getNearestRealChennaiArea(this.x, this.z);
      if (this.macro) {
        this.spawnVehiclesAround(this.x, this.z, false);
      }
    }

    // Rebuild O(N) pedestrian spatial hash and scatter only nearby pedestrians from horns / speeding cars
    this.pedGrid.clear();
    for (let i = 0; i < this.pedestrians.length; i++) {
      const p = this.pedestrians[i];
      if (!p.group.visible) continue;
      this.pedGrid.insert({ id: p.id, x: p.x - 1, y: p.z - 1, w: 2, h: 2, idx: i });
    }
    const alertRadius = this.hornPulse > 0.1 ? 44 : activeVeh && Math.abs(this.speed) > 22 ? 24 : 0;
    if (alertRadius > 0) {
      const nearby = this.pedGrid.queryRect(
        this.x - alertRadius,
        this.z - alertRadius,
        alertRadius * 2,
        alertRadius * 2
      );
      for (const hit of nearby) {
        const p = this.pedestrians[hit.idx];
        const dxP = p.x - this.x;
        const dzP = p.z - this.z;
        const dP = Math.hypot(dxP, dzP);
        if (dP > 0.2 && dP < alertRadius) {
          p.yaw = Math.atan2(dxP, dzP);
          p.walkTimer = 1.6;
        }
      }
    }

    for (let i = 0; i < this.pedestrians.length; i++) {
      const p = this.pedestrians[i];
      if (!p.group.visible) continue;
      const fleeing = p.walkTimer > 0 && p.walkTimer < 1.65 && Math.hypot(p.x - this.x, p.z - this.z) < 48;
      const stepSpd = fleeing ? p.speed * 2.25 : p.speed;
      if (!fleeing) {
        p.walkTimer -= dt;
        if (p.walkTimer <= 0) {
          p.walkTimer = 4 + (i % 5) * 1.6;
          p.yaw += Math.PI;
        }
      } else {
        p.walkTimer -= dt;
      }
      p.x += Math.sin(p.yaw) * stepSpd * dt;
      p.z += Math.cos(p.yaw) * stepSpd * dt;
      p.phase += dt * (fleeing ? 11.5 : 7.2);
      p.group.position.set(p.x, p.y, p.z);
      p.group.rotation.y = p.yaw;
      const ps = Math.sin(p.phase) * (fleeing ? 0.78 : 0.58);
      p.legL.rotation.x = ps;
      p.legR.rotation.x = -ps;
      p.armL.rotation.x = -ps * 0.7;
      p.armR.rotation.x = ps * 0.7;
      // Relaxed arms + procedural skeleton walk cycle for SkinnedMesh GLB NPCs
      if (p.rigBones) {
        animateCharacterRig(p.rigBones, ps * 0.85, 0);
      }
      if (p.glbWrapper) {
        p.glbWrapper.position.y = Math.abs(Math.sin(p.phase)) * (fleeing ? 0.28 : 0.14);
        p.glbWrapper.rotation.z = Math.sin(p.phase) * (fleeing ? 0.06 : 0.025);
      }
    }

    // Step drift smoke puffs
    for (let i = 0; i < this.smokePuffs.length; i++) {
      const pf = this.smokePuffs[i];
      if (!pf.active) continue;
      pf.age += dt;
      if (pf.age >= pf.maxAge) {
        pf.active = false;
        pf.mesh.visible = false;
        continue;
      }
      const u = pf.age / pf.maxAge;
      pf.mesh.position.x += pf.vx * dt;
      pf.mesh.position.y += pf.vy * dt;
      pf.mesh.position.z += pf.vz * dt;
      pf.mesh.scale.setScalar(0.7 + u * 2.4);
      (pf.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - u) * 0.42;
    }

    // Step expanding golden horn wave ring
    if (this.hornPulse > 0) {
      const p = 1 - this.hornPulse / 0.65;
      this.hornRing.visible = true;
      this.hornRing.position.set(this.x, this.y + 0.5, this.z);
      this.hornRing.scale.setScalar(1 + p * 6.5);
      (this.hornRing.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.75;
    } else {
      this.hornRing.visible = false;
    }

    this.syncMeshes();
  }

  private syncMeshes(): void {
    const foX = this.macro ? this.macro.floatingOrigin.offsetX : 0;
    const foZ = this.macro ? this.macro.floatingOrigin.offsetZ : 0;

    this.group.position.set(-foX, 0, -foZ);

    for (const v of this.vehicles) {
      v.group.visible = true;
      v.group.position.set(v.x, v.y, v.z);
      v.group.rotation.order = 'YXZ';
      v.group.rotation.y = v.yaw;
      // Gently relax unseated vehicle suspension back to flat
      if (v.id !== this.activeVehicleId) {
        v.bodyPitch *= 0.88;
        v.bodyRoll *= 0.88;
      }
      v.group.rotation.x = v.bodyPitch;
      v.group.rotation.z = v.bodyRoll;
    }

    // Sync Kai avatar visibility, seat attachment (bikes & open auto-rickshaws!), & walk/riding animation
    const activeVeh =
      this.activeVehicleId !== null
        ? this.vehicles.find((v) => v.id === this.activeVehicleId) ?? null
        : null;
    const isOpenVehicle =
      activeVeh !== null && (activeVeh.spec.kind === 'bike' || activeVeh.spec.kind === 'auto');

    if (activeVeh && isOpenVehicle) {
      const seat =
        VEHICLE_SEAT_SPECS[activeVeh.spec.assetId] ??
        (activeVeh.spec.kind === 'auto'
          ? { y: 0.28, z: 0.55, scale: 0.72, lean: 0.08, isAuto: true }
          : { y: 0.36, z: -0.45, scale: 0.80, lean: 0.26 });
      // Reparent Kai onto the active motorcycle/auto so he inherits exact yaw, lean, pitch, and speed!
      if (this.playerBuilt.group.parent !== activeVeh.group) {
        activeVeh.group.add(this.playerBuilt.group);
      }
      this.playerBuilt.contactShadow.visible = false;
      this.playerBuilt.group.visible = !this.overview;
      this.playerBuilt.group.position.set(0, seat.y, seat.z);
      this.playerBuilt.group.rotation.set(0, 0, 0);
      this.playerBuilt.group.scale.setScalar(seat.scale);
      // Fallback boxy Kai riding pose
      this.playerBuilt.legL.rotation.x = -1.05;
      this.playerBuilt.legR.rotation.x = -1.05;
      this.playerBuilt.armL.rotation.x = -0.95;
      this.playerBuilt.armR.rotation.x = -0.95;
      if (this.playerGlbWrapper) {
        this.playerGlbWrapper.position.set(0, 0, 0);
        this.playerGlbWrapper.rotation.set(0, 0, 0);
      }
      if (this.playerRigBones) {
        poseCharacterSeatedOnVehicle(this.playerRigBones, seat, activeVeh.bodyRoll);
      }
    } else {
      const onFoot = activeVeh === null;
      if (this.playerBuilt.group.parent !== this.group) {
        this.group.add(this.playerBuilt.group);
      }
      this.playerBuilt.contactShadow.visible = true;
      this.playerBuilt.group.scale.setScalar(1);
      this.playerBuilt.group.visible = onFoot && !this.overview;
      this.playerBuilt.group.position.set(this.x, this.y, this.z);
      this.playerBuilt.group.rotation.set(0, this.yaw, 0);
      const swing = this.speed > 1 ? Math.sin(this.walkPhase) * 0.65 : 0;
      this.playerBuilt.legL.rotation.x = swing;
      this.playerBuilt.legR.rotation.x = -swing;
      this.playerBuilt.armL.rotation.x = -swing * 0.7;
      this.playerBuilt.armR.rotation.x = swing * 0.7;
      if (this.playerRigBones) {
        const idleBreath = this.speed > 1 ? 0 : Math.sin(performance.now() * 0.0022);
        animateCharacterRig(this.playerRigBones, swing * 0.9, idleBreath);
      }
      if (this.playerGlbWrapper) {
        if (this.speed > 1) {
          this.playerGlbWrapper.position.y = Math.abs(Math.sin(this.walkPhase)) * 0.22;
          this.playerGlbWrapper.rotation.z = Math.sin(this.walkPhase) * 0.04;
        } else {
          this.playerGlbWrapper.position.y = Math.sin(performance.now() * 0.0022) * 0.03;
          this.playerGlbWrapper.rotation.z = 0;
        }
      }
    }

    if (this.waypoint && this.waypointBeacon.visible) {
      this.waypointBeacon.rotation.y += 0.015;
    }
  }

  public isOnBike(): boolean {
    if (this.activeVehicleId === null) return false;
    const v = this.vehicles.find((item) => item.id === this.activeVehicleId);
    return v?.spec.kind === 'bike';
  }

  public isInAircraft(): boolean {
    if (this.activeVehicleId === null) return false;
    const v = this.vehicles.find((item) => item.id === this.activeVehicleId);
    return v?.spec.kind === 'helicopter' || v?.spec.kind === 'aeroplane';
  }

  /** Summons a flyable GLB Attack Helicopter or Airbus Aeroplane right ahead of Kai. */
  public spawnAircraft(kind: AircraftKind): string {
    const dist = kind === 'aeroplane' ? 42 : 28;
    const sx = this.x + Math.sin(this.yaw) * dist;
    const sz = this.z + Math.cos(this.yaw) * dist;
    const sy = this.macro ? this.macro.getSurfaceInfo(sx, sz).y : CHENNAI_LAYER_Y.arterialRoad;
    const build = kind === 'helicopter' ? buildHelicopterMesh(0x0ea5e9) : buildAeroplaneMesh(0xf59e0b);
    const displayName = kind === 'helicopter' ? 'Marina Attack Chopper' : 'Chennai Airbus Skyjet';
    const glbAssetId = AIRCRAFT_GLB_IDS[kind];
    const spec: ChennaiVehicleSpec = {
      assetId: glbAssetId,
      displayName,
      kind,
      targetHeightWu: kind === 'helicopter' ? 6.4 : 10.2,
      maxFootprintWu: kind === 'helicopter' ? 22 : 48,
      maxSpeedWu: kind === 'helicopter' ? 145 : 230,
      accelWu: kind === 'helicopter' ? 80 : 95,
      turnRate: kind === 'helicopter' ? 1.95 : 1.45,
      bodyColor: kind === 'helicopter' ? 0x0ea5e9 : 0xf59e0b,
    };
    const root = new THREE.Group();
    root.name = `chennai_${kind}_${this.vehicles.length + 1}`;
    root.add(build.group);
    root.position.set(sx, sy, sz);
    root.rotation.set(0, this.yaw, 0);
    this.vehiclesGroup.add(root);

    const inst: DrivableVehicleInstance = {
      id: Date.now() + this.vehicles.length + 1,
      spec,
      x: sx,
      y: sy,
      z: sz,
      yaw: this.yaw,
      speed: 0,
      vy: 0,
      hp: 100,
      bodyPitch: 0,
      bodyRoll: 0,
      group: root,
      fallbackGroup: build.group,
      glbMounted: false,
      wheels: [],
      taillightMat: null,
      mainRotor: build.mainRotor,
      tailRotor: build.tailRotor,
      propeller: build.propeller,
      strobeMat: build.strobeMat,
    };
    this.vehicles.push(inst);
    this.upgradeAircraftGlbs(glbAssetId);
    if (!inst.glbMounted && this.registry) {
      void this.registry.preloadAsset(glbAssetId).then((ok) => {
        if (ok) this.upgradeAircraftGlbs(glbAssetId);
      });
    }
    return displayName;
  }

  public getHudState(): PlayableChennaiHudState {
    let nearbyPrompt: string | null = null;
    const activeVeh =
      this.activeVehicleId !== null
        ? this.vehicles.find((v) => v.id === this.activeVehicleId) ?? null
        : null;

    if (!activeVeh && !this.overview) {
      let best: DrivableVehicleInstance | null = null;
      let bestDist = 18;
      for (const v of this.vehicles) {
        const d = Math.hypot(v.x - this.x, v.z - this.z);
        if (d < bestDist) {
          bestDist = d;
          best = v;
        }
      }
      if (best) {
        nearbyPrompt = `Press F to drive ${best.spec.displayName}`;
      }
    }

    // Emit live radar blips in macro world coordinates so Radar.tsx stays aligned 1:1 with OSM streets
    const radarBlips: PlayableChennaiRadarBlip[] = [];
    for (const v of this.vehicles) {
      if (v.id === this.activeVehicleId) continue;
      if (Math.hypot(v.x - this.x, v.z - this.z) > 620) continue;
      radarBlips.push({
        x: v.x,
        z: v.z,
        yaw: v.yaw,
        kind: v.spec.kind === 'police' ? 'police' : 'vehicle',
      });
    }
    for (const p of this.pedestrians) {
      if (!p.group.visible || !p.isPoliceOfficer) continue;
      if (Math.hypot(p.x - this.x, p.z - this.z) > 360) continue;
      radarBlips.push({
        x: p.x,
        z: p.z,
        yaw: p.yaw,
        kind: 'police',
      });
    }
    // Emit Greater Chennai district service POIs (Safehouse, Garage, Arms Supply, Tea Stall)
    for (const sp of this.serviceWorldPois) {
      radarBlips.push({ x: sp.x, z: sp.z, kind: sp.radarKind });
      if (!nearbyPrompt && Math.hypot(sp.x - this.x, sp.z - this.z) < 28) {
        nearbyPrompt = `${sp.label} · ${sp.prompt}`;
      }
    }

    if (this.waypoint) {
      radarBlips.push({
        x: this.waypoint.x,
        z: this.waypoint.z,
        kind: 'target',
      });
    }

    return {
      x: this.x,
      z: this.z,
      y: this.y,
      yaw: this.yaw,
      speedKmh: Math.round(Math.abs(this.speed) * (activeVeh ? 1.45 : 0.9)),
      inVehicle: Boolean(activeVeh),
      vehicleName: activeVeh ? activeVeh.spec.displayName : '',
      vehicleHpPct: activeVeh ? Math.round(activeVeh.hp) : 100,
      nearbyPrompt,
      areaLabel: this.areaLabel,
      streetName: this.streetName,
      vehicleCount: this.vehicles.length,
      overview: this.overview,
      hornPulse: this.hornPulse,
      radarBlips,
    };
  }

  public dispose(): void {
    this.group.parent?.remove(this.group);
    this.group.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) {
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) mat?.dispose();
      }
    });
  }
}
