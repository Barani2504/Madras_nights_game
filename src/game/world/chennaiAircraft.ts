import * as THREE from 'three';

/**
 * chennaiAircraft.ts — Flyable 3D Helicopter & Aeroplane Models, Flight Physics & GTA-Style Cheat Codes
 *
 * Cheat codes (type directly while playing — ZERO conflicts with WASD/F/C/Q/R/H/M/O/E):
 *   - BUZZ / ZING / LYNX  -> Summons Marina Attack Chopper (Helicopter)
 *   - ZULU / BLITZ / VULT -> Summons Chennai Airbus Skyjet (Aeroplane)
 */

export type AircraftKind = 'helicopter' | 'aeroplane';

export interface AircraftCheatMatch {
  readonly code: string;
  readonly kind: AircraftKind;
  readonly label: string;
}

export const AIRCRAFT_CHEAT_CODES: readonly AircraftCheatMatch[] = [
  { code: 'BUZZ', kind: 'helicopter', label: 'Marina Attack Chopper' },
  { code: 'ZING', kind: 'helicopter', label: 'Marina Attack Chopper' },
  { code: 'LYNX', kind: 'helicopter', label: 'Marina Attack Chopper' },
  { code: 'ZULU', kind: 'aeroplane', label: 'Chennai Airbus Skyjet' },
  { code: 'BLITZ', kind: 'aeroplane', label: 'Chennai Airbus Skyjet' },
  { code: 'VULT', kind: 'aeroplane', label: 'Chennai Airbus Skyjet' },
] as const;

export interface AircraftSpawnPadSpec {
  readonly id: string;
  readonly label: string;
  readonly kind: AircraftKind;
  readonly zoneId: 2 | 5 | 7;
  readonly lat: number;
  readonly lon: number;
  readonly yawRad: number;
}

/** Real open aprons & helipads hooked to Z7 Airport Runway 07, Z2 Marina Coast & Z5 Guindy. */
export const AIRCRAFT_SPAWN_PADS: readonly AircraftSpawnPadSpec[] = [
  {
    id: 'airport_runway_07',
    label: 'Chennai Airport Runway 07',
    kind: 'aeroplane',
    zoneId: 7,
    lat: 12.9941,
    lon: 80.1709,
    yawRad: 1.24,
  },
  {
    id: 'marina_coastal_helipad',
    label: 'Marina Coastal Helipad',
    kind: 'helicopter',
    zoneId: 2,
    lat: 13.0462,
    lon: 80.2836,
    yawRad: 0.0,
  },
  {
    id: 'guindy_helipad',
    label: 'Guindy Estate Helipad',
    kind: 'helicopter',
    zoneId: 5,
    lat: 13.0052,
    lon: 80.2215,
    yawRad: 0.5,
  },
] as const;

/** Rolling uppercase keyboard buffer implementing classic GTA-style typed cheat codes. */
export class CheatCodeBuffer {
  private buf = '';
  private readonly maxLen: number;

  constructor(maxLen = 20) {
    this.maxLen = maxLen;
  }

  public pushKey(key: string): AircraftCheatMatch | null {
    if (!key || key.length !== 1) return null;
    const ch = key.toUpperCase();
    if (ch < 'A' || ch > 'Z') return null;
    this.buf = (this.buf + ch).slice(-this.maxLen);
    for (let i = 0; i < AIRCRAFT_CHEAT_CODES.length; i++) {
      const c = AIRCRAFT_CHEAT_CODES[i];
      if (this.buf.endsWith(c.code)) {
        this.buf = '';
        return c;
      }
    }
    return null;
  }

  public reset(): void {
    this.buf = '';
  }
}

export interface AircraftMeshBuild {
  readonly group: THREE.Group;
  readonly mainRotor?: THREE.Object3D;
  readonly tailRotor?: THREE.Object3D;
  readonly propeller?: THREE.Object3D;
  readonly strobeMat: THREE.MeshStandardMaterial;
}

/** Multi-part 3D coastal helicopter (Marina Air Chopper) facing +Z, skids resting at y = 0. */
export function buildHelicopterMesh(bodyColor = 0x0ea5e9): AircraftMeshBuild {
  const group = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.34, metalness: 0.55 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.52, metalness: 0.65 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    roughness: 0.08,
    metalness: 0.1,
    transmission: 0.72,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
  });
  const rotorMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.45, metalness: 0.7 });
  const redNavMat = new THREE.MeshStandardMaterial({ color: 0xff3b30, emissive: 0xff3b30, emissiveIntensity: 1.6 });
  const greenNavMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 1.6 });
  const strobeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.8 });

  // Main cabin body
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.8, 6.8), hullMat);
  cabin.position.set(0, 2.4, 0.4);
  group.add(cabin);

  // Rounded glass cockpit canopy (+Z nose)
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(3.1, 1.9, 2.8), glassMat);
  canopy.position.set(0, 2.55, 4.2);
  canopy.rotation.x = 0.22;
  group.add(canopy);

  // Tail boom + vertical fin
  const boom = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.0, 7.6), hullMat);
  boom.position.set(0, 2.6, -6.4);
  group.add(boom);

  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.28, 2.4, 1.6), hullMat);
  fin.position.set(0, 3.6, -9.8);
  fin.rotation.x = -0.22;
  group.add(fin);

  const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), strobeMat);
  strobe.position.set(0, 4.9, -10.1);
  group.add(strobe);

  // Twin landing skids touching y = 0
  for (const s of [-1, 1]) {
    const skid = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 7.8), trimMat);
    skid.position.set(s * 1.95, 0.11, 0.6);
    const strutF = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.35, 0.25), trimMat);
    strutF.position.set(s * 1.65, 0.72, 2.2);
    strutF.rotation.z = s * 0.26;
    const strutR = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.35, 0.25), trimMat);
    strutR.position.set(s * 1.65, 0.72, -1.2);
    strutR.rotation.z = s * 0.26;
    const nav = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 6), s < 0 ? redNavMat : greenNavMat);
    nav.position.set(s * 1.8, 1.9, 1.8);
    group.add(skid, strutF, strutR, nav);
  }

  // Main rotor mast + 4-blade hub
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 1.4, 8), trimMat);
  mast.position.set(0, 4.4, 0.2);
  group.add(mast);

  const mainRotor = new THREE.Group();
  mainRotor.position.set(0, 5.15, 0.2);
  const b1 = new THREE.Mesh(new THREE.BoxGeometry(15.6, 0.1, 0.55), rotorMat);
  const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.1, 15.6), rotorMat);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.36, 8), trimMat);
  mainRotor.add(b1, b2, hub);
  group.add(mainRotor);

  // Tail rotor
  const tailRotor = new THREE.Group();
  tailRotor.position.set(0.56, 3.6, -10.1);
  const tb1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.8, 0.24), rotorMat);
  const tb2 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 2.8), rotorMat);
  tailRotor.add(tb1, tb2);
  group.add(tailRotor);

  return { group, mainRotor, tailRotor, strobeMat };
}

/** Multi-part 3D propeller aeroplane (Chennai Sky Plane) facing +Z, wheels resting at y = 0. */
export function buildAeroplaneMesh(bodyColor = 0xf59e0b): AircraftMeshBuild {
  const group = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.32, metalness: 0.42 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.38, metalness: 0.25 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.65 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x93c5fd,
    roughness: 0.08,
    metalness: 0.1,
    transmission: 0.72,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
  });
  const redNavMat = new THREE.MeshStandardMaterial({ color: 0xff3b30, emissive: 0xff3b30, emissiveIntensity: 1.6 });
  const greenNavMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 1.6 });
  const strobeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.8 });

  // Fuselage
  const fuselage = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.1, 12.6), hullMat);
  fuselage.position.set(0, 2.1, 0);
  group.add(fuselage);

  // White racing stripe along fuselage
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.42, 12.2), stripeMat);
  stripe.position.set(0, 2.0, 0);
  group.add(stripe);

  // Cockpit glass canopy
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.25, 3.6), glassMat);
  canopy.position.set(0, 3.45, 0.8);
  group.add(canopy);

  // Main wings (high-wing coastal bush/touring plane silhouette)
  const wing = new THREE.Mesh(new THREE.BoxGeometry(19.6, 0.28, 2.9), stripeMat);
  wing.position.set(0, 3.25, 0.9);
  group.add(wing);

  // Wingtip navigation lights
  const navL = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 6), redNavMat);
  navL.position.set(-9.8, 3.28, 1.1);
  const navR = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 6), greenNavMat);
  navR.position.set(9.8, 3.28, 1.1);
  group.add(navL, navR);

  // Tailplane & vertical fin
  const hStab = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.22, 1.7), stripeMat);
  hStab.position.set(0, 2.35, -5.6);
  const vFin = new THREE.Mesh(new THREE.BoxGeometry(0.26, 2.9, 2.1), hullMat);
  vFin.position.set(0, 3.6, -5.4);
  const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), strobeMat);
  strobe.position.set(0, 5.15, -5.6);
  group.add(hStab, vFin, strobe);

  // Tricycle landing gear resting strictly at y = 0
  const wheelGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.34, 10);
  wheelGeo.rotateZ(Math.PI / 2);
  const gearPositions: Array<[number, number, number]> = [
    [0, 0.55, 4.6],
    [-1.95, 0.55, -0.4],
    [1.95, 0.55, -0.4],
  ];
  for (const [gx, gy, gz] of gearPositions) {
    const wh = new THREE.Mesh(wheelGeo, darkMat);
    wh.position.set(gx, gy, gz);
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.1, 0.18), darkMat);
    strut.position.set(gx, 1.1, gz);
    group.add(wh, strut);
  }

  // Spinning nose propeller (+Z nose)
  const propeller = new THREE.Group();
  propeller.position.set(0, 2.1, 6.55);
  const pCone = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.85, 8), darkMat);
  pCone.rotation.x = Math.PI / 2;
  const pb1 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 4.1, 0.08), darkMat);
  const pb2 = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.28, 0.08), darkMat);
  propeller.add(pCone, pb1, pb2);
  group.add(propeller);

  return { group, propeller, strobeMat };
}

export const AIRCRAFT_GLB_IDS = {
  helicopter: 'veh_attack_heli',
  aeroplane: 'veh_aeroplane',
} as const;

export interface BoundAircraftParts {
  mainRotor?: THREE.Object3D;
  tailRotor?: THREE.Object3D;
  propeller?: THREE.Object3D;
}

/** Locates real rotating rotor/tail-rotor/spinner nodes inside compiled aircraft GLBs. */
export function bindAircraftGlbRotors(root: THREE.Object3D): BoundAircraftParts {
  const found: BoundAircraftParts = {};
  root.traverse((obj) => {
    const nm = (obj.name || '').toLowerCase();
    // Prefer exact baked +Y-up / +X-axis pivots emitted by tools/build_aircraft_glbs.py
    if (nm === 'main_rotor_pivot') {
      found.mainRotor = obj;
    } else if (nm === 'tail_rotor_pivot') {
      found.tailRotor = obj;
    } else if (!found.mainRotor && (nm === 'rotorbladehub_low' || nm.includes('mainrotor') || nm.includes('rotorhub'))) {
      found.mainRotor = obj;
    } else if (!found.tailRotor && (nm === 'tailrotorblades_low' || nm.includes('tailrotor'))) {
      found.tailRotor = obj;
    } else if (!found.propeller && (nm.includes('engine_spinner') || nm.includes('propeller'))) {
      found.propeller = obj;
    }
  });
  return found;
}

export interface AircraftFlightState {
  kind: AircraftKind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  vy: number;
  pitch: number;
  roll: number;
  /** Optional rotor spool fraction (0..1); defaults to 1.0 when omitted for immediate response. */
  rotorRpm?: number;
}

export interface AircraftFlightInput {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  climb: boolean; // Space / E
  descend: boolean; // Shift / Q
  groundY: number;
  dt: number;
}

/** Smooth GTA-style arcade flight physics for both Helicopter & Aeroplane. */
export function stepAircraftPhysics(state: AircraftFlightState, input: AircraftFlightInput): void {
  const dt = Math.min(0.05, Math.max(0.001, input.dt));
  const throttle = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
  const steer = (input.left ? 1 : 0) - (input.right ? 1 : 0);
  const vert = (input.climb ? 1 : 0) - (input.descend ? 1 : 0);
  const damp = 1 - Math.exp(-6.5 * dt);

  if (state.kind === 'helicopter') {
    // Realistic rotor spool-up before full collective lift
    const rpm = state.rotorRpm === undefined ? 1.0 : Math.max(0, Math.min(1, state.rotorRpm));
    if (state.rotorRpm !== undefined) {
      const targetRpm = input.climb || input.forward || input.backward || input.left || input.right ? 1.0 : state.y > input.groundY + 0.3 ? 0.92 : 0.48;
      state.rotorRpm = rpm + (targetRpm - rpm) * (1 - Math.exp(-2.4 * dt));
    }
    const liftFactor = state.rotorRpm === undefined ? 1.0 : Math.max(0.25, state.rotorRpm);
    const maxSpeed = 145;
    state.speed += (throttle * maxSpeed * liftFactor - state.speed) * (1 - Math.exp(-2.8 * dt));
    state.yaw += steer * 1.95 * dt;
    const targetVy = vert * 58 * liftFactor;
    state.vy += (targetVy - state.vy) * (1 - Math.exp(-5.0 * dt));
    state.y = Math.max(input.groundY, Math.min(580, state.y + state.vy * dt));
    if (state.y <= input.groundY + 0.05 && state.vy < 0) state.vy = 0;

    state.x += Math.sin(state.yaw) * state.speed * dt;
    state.z += Math.cos(state.yaw) * state.speed * dt;

    const targetPitch = (state.speed / maxSpeed) * 0.28;
    const targetRoll = steer * -0.34;
    state.pitch += (targetPitch - state.pitch) * damp;
    state.roll += (targetRoll - state.roll) * damp;
  } else {
    // Aeroplane: runway accel -> automatic lift past takeoff speed (38 wu/s)
    const maxSpeed = 230;
    if (throttle > 0) {
      state.speed = Math.min(maxSpeed, state.speed + 85 * dt);
    } else if (throttle < 0) {
      state.speed = Math.max(0, state.speed - 95 * dt);
    } else {
      const airborne = state.y > input.groundY + 0.5;
      state.speed = Math.max(airborne ? 55 : 0, state.speed - (airborne ? 10 : 28) * dt);
    }
    const speedFactor = Math.min(1, state.speed / 50);
    state.yaw += steer * 1.45 * speedFactor * dt;

    const canLift = state.speed >= 38;
    const targetVy = canLift
      ? vert !== 0
        ? vert * 62
        : state.y <= input.groundY + 0.5 && state.speed > 75
          ? 18
          : 0
      : -18;
    state.vy += (targetVy - state.vy) * (1 - Math.exp(-4.5 * dt));
    state.y = Math.max(input.groundY, Math.min(680, state.y + state.vy * dt));
    if (state.y <= input.groundY + 0.05 && state.vy < 0) state.vy = 0;

    state.x += Math.sin(state.yaw) * state.speed * dt;
    state.z += Math.cos(state.yaw) * state.speed * dt;

    const targetPitch = canLift ? Math.max(-0.32, Math.min(0.32, -state.vy / 150)) : 0;
    const targetRoll = steer * -0.45 * speedFactor;
    state.pitch += (targetPitch - state.pitch) * damp;
    state.roll += (targetRoll - state.roll) * damp;
  }
}
