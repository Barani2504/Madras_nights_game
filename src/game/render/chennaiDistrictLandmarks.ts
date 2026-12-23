import * as THREE from 'three';
import { chennaiLatLonToMacroWorld } from '../world/worldCoords';
import { sampleChennaiGroundY } from '../world/chennaiSectorElevation';
import { buildTrafficPoliceBoothPlacements } from '../world/chennaiStreetFurniture';

/**
 * chennaiDistrictLandmarks.ts — Full Z0–Z7 GTA: San Andreas–Style Greater Chennai
 * District Landmarks, Living World Safehouses/Garages, Coastal/Airport Hubs & Props.
 *
 * Every single asset is grounded via `sampleChennaiGroundY(x, z, wuPerM)` with zero float,
 * zero external network calls, and respects the `1987` vs `2026` era toggle.
 */

export type DistrictLandmarkEra = 'both' | '2026';

export interface DistrictLandmarkSpec {
  readonly id: string;
  readonly name: string;
  readonly zoneId: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
  readonly lat: number;
  readonly lon: number;
  readonly era: DistrictLandmarkEra;
  readonly yawRad: number;
  readonly kind:
    | 'pondy_bazaar_arch'
    | 'harbour_gantry_yard'
    | 'marina_lighthouse'
    | 'vivekanandar_illam'
    | 'santhome_basilica'
    | 'nochikuppam_boats'
    | 'coastal_helipad'
    | 'anna_nagar_tower'
    | 'guindy_helipad'
    | 'tidel_park'
    | 'omr_toll_plaza'
    | 'chennai_airport';
}

export const CHENNAI_DISTRICT_LANDMARKS: readonly DistrictLandmarkSpec[] = [
  {
    id: 'z0_pondy_bazaar_arch',
    name: 'Pondy Bazaar Canopy Arch',
    zoneId: 0,
    lat: 13.0414,
    lon: 80.2382,
    era: 'both',
    yawRad: 1.52,
    kind: 'pondy_bazaar_arch',
  },
  {
    id: 'z1_harbour_gantry_yard',
    name: 'Chennai Harbour Container Terminal',
    zoneId: 1,
    lat: 13.0972,
    lon: 80.2965,
    era: 'both',
    yawRad: 0.12,
    kind: 'harbour_gantry_yard',
  },
  {
    id: 'z2_marina_lighthouse',
    name: 'Marina Beach Lighthouse',
    zoneId: 2,
    lat: 13.03963,
    lon: 80.27942,
    era: 'both',
    yawRad: 0.0,
    kind: 'marina_lighthouse',
  },
  {
    id: 'z2_vivekanandar_illam',
    name: 'Vivekanandar Illam',
    zoneId: 2,
    lat: 13.0494,
    lon: 80.2804,
    era: 'both',
    yawRad: 0.14,
    kind: 'vivekanandar_illam',
  },
  {
    id: 'z2_santhome_basilica',
    name: 'Santhome Basilica',
    zoneId: 2,
    lat: 13.0335,
    lon: 80.2776,
    era: 'both',
    yawRad: Math.PI * 0.5,
    kind: 'santhome_basilica',
  },
  {
    id: 'z2_nochikuppam_boats',
    name: 'Nochikuppam Fishing Boats',
    zoneId: 2,
    lat: 13.0365,
    lon: 80.2802,
    era: 'both',
    yawRad: 0.12,
    kind: 'nochikuppam_boats',
  },
  {
    id: 'z2_coastal_helipad',
    name: 'Marina Coastal Helipad',
    zoneId: 2,
    lat: 13.0462,
    lon: 80.2836,
    era: 'both',
    yawRad: 0.0,
    kind: 'coastal_helipad',
  },
  {
    id: 'z4_anna_nagar_tower',
    name: 'Anna Nagar Tower Park',
    zoneId: 4,
    lat: 13.0850,
    lon: 80.2101,
    era: 'both',
    yawRad: 0.0,
    kind: 'anna_nagar_tower',
  },
  {
    id: 'z5_guindy_helipad',
    name: 'Guindy Estate Helipad',
    zoneId: 5,
    lat: 13.0052,
    lon: 80.2215,
    era: 'both',
    yawRad: 0.5,
    kind: 'guindy_helipad',
  },
  {
    id: 'z6_tidel_park',
    name: 'Tidel Park IT Campus',
    zoneId: 6,
    lat: 12.98969,
    lon: 80.24873,
    era: '2026',
    yawRad: 0.15,
    kind: 'tidel_park',
  },
  {
    id: 'z6_omr_toll_plaza',
    name: 'OMR Expressway Toll Plaza',
    zoneId: 6,
    lat: 12.9611,
    lon: 80.2446,
    era: '2026',
    yawRad: 0.08,
    kind: 'omr_toll_plaza',
  },
  {
    id: 'z7_chennai_airport',
    name: 'Chennai International Airport (Runway 07)',
    zoneId: 7,
    lat: 12.9941,
    lon: 80.1709,
    era: 'both',
    yawRad: 1.24,
    kind: 'chennai_airport',
  },
] as const;

export interface WorldUtilitySpot {
  readonly id: string;
  readonly label: string;
  readonly kind: 'safehouse' | 'garage' | 'shop';
  readonly zoneId: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
  readonly lat: number;
  readonly lon: number;
  readonly unlockByDefault: boolean;
  readonly colorHex: number;
}

/** GTA: San Andreas–style Safehouses & Respray Garages spanning Z0..Z7. */
export const CHENNAI_LIVING_SPOTS: readonly WorldUtilitySpot[] = [
  { id: 'safehouse_marina', label: 'Marina Promenade Safehouse', kind: 'safehouse', zoneId: 2, lat: 13.0500, lon: 80.2824, unlockByDefault: true, colorHex: 0x22c55e },
  { id: 'safehouse_tnagar', label: 'T. Nagar Flat Safehouse', kind: 'safehouse', zoneId: 0, lat: 13.0422, lon: 80.2356, unlockByDefault: false, colorHex: 0x22c55e },
  { id: 'safehouse_annanagar', label: 'Anna Nagar Villa Safehouse', kind: 'safehouse', zoneId: 4, lat: 13.0856, lon: 80.2122, unlockByDefault: false, colorHex: 0x22c55e },
  { id: 'safehouse_omr', label: 'OMR Coastal Loft Safehouse', kind: 'safehouse', zoneId: 6, lat: 12.9788, lon: 80.2508, unlockByDefault: false, colorHex: 0x22c55e },
  { id: 'garage_pudupet', label: 'Pudupet Custom Shop', kind: 'garage', zoneId: 3, lat: 13.0685, lon: 80.2662, unlockByDefault: true, colorHex: 0x38bdf8 },
  { id: 'garage_tnagar', label: 'T. Nagar Pay-n-Spray', kind: 'garage', zoneId: 0, lat: 13.0402, lon: 80.2328, unlockByDefault: true, colorHex: 0x38bdf8 },
  { id: 'garage_koyambedu', label: 'Koyambedu Garage', kind: 'garage', zoneId: 4, lat: 13.0715, lon: 80.2055, unlockByDefault: true, colorHex: 0x38bdf8 },
  { id: 'garage_omr', label: 'OMR Service Garage', kind: 'garage', zoneId: 6, lat: 12.9665, lon: 80.2468, unlockByDefault: true, colorHex: 0x38bdf8 },
] as const;

export interface DistrictAnimationHandles {
  rotatingObjects: THREE.Object3D[];
  pulsingHalos: THREE.MeshBasicMaterial[];
  update: (worldTime: number) => void;
}

export interface DistrictWorldBuildResult {
  allEraGroup: THREE.Group;
  modern2026Group: THREE.Group;
  trafficBoothInst: THREE.InstancedMesh;
  anim: DistrictAnimationHandles;
  landmarkCount: number;
}

function buildHelipadGroup(
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T
): THREE.Group {
  const g = new THREE.Group();
  const pad = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(18, 19, 0.9, 24)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.82 }))
  );
  pad.position.y = 0.2;
  const ring = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(13, 15, 24)),
    trackMat(new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide }))
  );
  ring.rotateX(-Math.PI * 0.5);
  ring.position.y = 0.72;
  const hMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
  const barL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.6, 0.16, 12)), hMat);
  barL.position.set(-4.2, 0.72, 0);
  const barR = barL.clone();
  barR.position.x = 4.2;
  const barM = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(8.4, 0.16, 1.6)), hMat);
  barM.position.y = 0.72;
  g.add(pad, ring, barL, barR, barM);
  return g;
}

/** Builds all Z0–Z7 hero district landmarks, traffic police booths & living-world halos. */
export function buildChennaiDistrictLandmarks(
  wuPerM: number,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T
): DistrictWorldBuildResult {
  const allEraGroup = new THREE.Group();
  allEraGroup.name = 'chennai_district_landmarks_all_eras';
  const modern2026Group = new THREE.Group();
  modern2026Group.name = 'chennai_district_landmarks_2026';

  const anim: DistrictAnimationHandles = {
    rotatingObjects: [],
    pulsingHalos: [],
    update(worldTime: number): void {
      for (let i = 0; i < anim.rotatingObjects.length; i++) {
        anim.rotatingObjects[i].rotation.y = worldTime * (1.1 + (i % 2) * 0.45);
      }
      const p = 0.45 + 0.35 * (0.5 + 0.5 * Math.sin(worldTime * 3.0));
      for (let i = 0; i < anim.pulsingHalos.length; i++) {
        anim.pulsingHalos[i].opacity = p;
      }
    },
  };

  for (const spec of CHENNAI_DISTRICT_LANDMARKS) {
    const pos = chennaiLatLonToMacroWorld(spec.lat, spec.lon, wuPerM);
    const groundY = sampleChennaiGroundY(pos.x, pos.z, wuPerM);
    const g = new THREE.Group();
    g.name = spec.id;

    switch (spec.kind) {
      case 'pondy_bazaar_arch': {
        const pillarMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.55 }));
        const canopyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.42 }));
        const pL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.8, 18, 2.8)), pillarMat);
        pL.position.set(-16, 8.5, 0);
        const pR = pL.clone();
        pR.position.x = 16;
        const beam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(36, 4.2, 4.8)), canopyMat);
        beam.position.set(0, 18.5, 0);
        g.add(pL, pR, beam);
        break;
      }
      case 'harbour_gantry_yard': {
        const steelMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.52, metalness: 0.45 }));
        const colors = [0xb91c1c, 0x1d4ed8, 0x15803d, 0xf59e0b];
        for (let ci = 0; ci < 8; ci++) {
          const stack = new THREE.Mesh(
            trackGeo(new THREE.BoxGeometry(10, 7 + (ci % 3) * 3.5, 22)),
            trackMat(new THREE.MeshStandardMaterial({ color: colors[ci % colors.length], roughness: 0.72 }))
          );
          stack.position.set(-42 + (ci % 4) * 16, 3.5 + (ci % 3) * 1.75 - 0.5, Math.floor(ci / 4) * 28 - 14);
          g.add(stack);
        }
        // Two tall harbour gantry cranes
        for (const gz of [-26, 26]) {
          const legA = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.2, 58, 3.2)), steelMat);
          legA.position.set(22, 28.5, gz - 8);
          const legB = legA.clone();
          legB.position.z = gz + 8;
          const boom = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(68, 3.8, 5.2)), steelMat);
          boom.position.set(38, 56, gz);
          g.add(legA, legB, boom);
        }
        break;
      }
      case 'marina_lighthouse': {
        const red = trackMat(new THREE.MeshStandardMaterial({ color: 0xc82e36, roughness: 0.48 }));
        const white = trackMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 }));
        const base = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(16, 18, 8, 12)), white);
        base.position.y = 3.5;
        g.add(base);
        for (let i = 0; i < 6; i++) {
          const seg = new THREE.Mesh(
            trackGeo(new THREE.CylinderGeometry(9 - i * 0.5, 9.6 - i * 0.5, 13, 12)),
            i % 2 === 0 ? red : white
          );
          seg.position.y = 13 + i * 13;
          g.add(seg);
        }
        const beacon = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(5, 5, 14)),
          trackMat(new THREE.MeshBasicMaterial({ color: 0xfff3b0 }))
        );
        beacon.position.y = 89;
        anim.rotatingObjects.push(beacon);
        const cap = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(8.5, 10, 12)), red);
        cap.position.y = 97;
        g.add(beacon, cap);
        break;
      }
      case 'vivekanandar_illam': {
        const wall = trackMat(new THREE.MeshStandardMaterial({ color: 0xf3a6a6, roughness: 0.68 }));
        const trim = trackMat(new THREE.MeshStandardMaterial({ color: 0xf8f4ec, roughness: 0.62 }));
        const hall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(44, 18, 34)), wall);
        hall.position.y = 8.5;
        const cornice = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(47, 2.2, 37)), trim);
        cornice.position.y = 18.2;
        const dome = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(11, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5)), trim);
        dome.position.y = 19.2;
        g.add(hall, cornice, dome);
        break;
      }
      case 'santhome_basilica': {
        const white = trackMat(new THREE.MeshStandardMaterial({ color: 0xf7f8fa, roughness: 0.52 }));
        const nave = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(28, 22, 58)), white);
        nave.position.y = 10.5;
        const spireMain = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(6.5, 42, 8)), white);
        spireMain.position.set(0, 42, 22);
        const spireRear = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(4.8, 26, 8)), white);
        spireRear.position.set(0, 34, -22);
        g.add(nave, spireMain, spireRear);
        break;
      }
      case 'nochikuppam_boats': {
        const palette = [0x0ea5e9, 0xef4444, 0xf59e0b, 0x10b981];
        for (let bi = 0; bi < 6; bi++) {
          const boat = new THREE.Mesh(
            trackGeo(new THREE.BoxGeometry(4.2, 1.9, 13.5)),
            trackMat(new THREE.MeshStandardMaterial({ color: palette[bi % palette.length], roughness: 0.65 }))
          );
          boat.position.set((bi % 3) * 8 - 8, 0.7, Math.floor(bi / 3) * 18 - 9);
          boat.rotation.y = (bi % 2 === 0 ? 1 : -1) * 0.14;
          g.add(boat);
        }
        break;
      }
      case 'coastal_helipad':
      case 'guindy_helipad': {
        g.add(buildHelipadGroup(trackGeo, trackMat));
        break;
      }
      case 'anna_nagar_tower': {
        const concrete = trackMat(new THREE.MeshStandardMaterial({ color: 0xe6e0d4, roughness: 0.68 }));
        const green = trackMat(new THREE.MeshStandardMaterial({ color: 0x2f6b41, roughness: 0.92 }));
        const plaza = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(36, 38, 1.2, 20)), green);
        plaza.position.y = 0.2;
        const shaft = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(6.5, 9.5, 62, 14)), concrete);
        shaft.position.y = 31;
        const deck = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(12, 10, 4.5, 16)), concrete);
        deck.position.y = 60;
        const cap = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(8, 10, 12)), concrete);
        cap.position.y = 67;
        g.add(plaza, shaft, deck, cap);
        break;
      }
      case 'tidel_park': {
        const glass = trackMat(
          new THREE.MeshPhysicalMaterial({
            color: 0x1e4e6e,
            emissive: 0x38bdf8,
            emissiveIntensity: 0.24,
            roughness: 0.16,
            metalness: 0.72,
          })
        );
        const frame = trackMat(new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.36, metalness: 0.55 }));
        const podium = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(110, 16, 86)), frame);
        podium.position.y = 7.5;
        const atrium = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(92, 68, 66)), glass);
        atrium.position.y = 49.5;
        const crown = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(98, 6, 72)), frame);
        crown.position.y = 85;
        g.add(podium, atrium, crown);
        break;
      }
      case 'omr_toll_plaza': {
        const canopy = trackMat(new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.38 }));
        const pillar = trackMat(new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.55 }));
        const roof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(58, 2.8, 16)), canopy);
        roof.position.y = 14;
        g.add(roof);
        for (const px of [-24, -8, 8, 24]) {
          const booth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.8, 14, 12)), pillar);
          booth.position.set(px, 6.5, 0);
          g.add(booth);
        }
        break;
      }
      case 'chennai_airport': {
        const runwayMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.85 }));
        const markMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
        const termMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.42, metalness: 0.4 }));
        const glassMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.2, metalness: 0.65 }));
        // Paved Runway 07/25 strip
        const runway = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(46, 0.9, 420)), runwayMat);
        runway.position.y = 0.2;
        g.add(runway);
        for (let mz = -180; mz <= 180; mz += 36) {
          const dash = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.2, 0.14, 18)), markMat);
          dash.position.set(0, 0.72, mz);
          g.add(dash);
        }
        // Terminal building + glass concourse + rotating radar ATC tower
        const term = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(54, 18, 120)), termMat);
        term.position.set(-72, 8.5, -20);
        const glass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4, 12, 114)), glassMat);
        glass.position.set(-44.5, 9, -20);
        const atcShaft = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(5, 7, 56, 10)), termMat);
        atcShaft.position.set(-64, 27.5, 68);
        const atcCab = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(9.5, 6.5, 8, 12)), glassMat);
        atcCab.position.set(-64, 57, 68);
        const radar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(12, 2.2, 1.8)), markMat);
        radar.position.set(-64, 63, 68);
        anim.rotatingObjects.push(radar);
        g.add(term, glass, atcShaft, atcCab, radar);
        break;
      }
    }

    g.position.set(pos.x, groundY, pos.z);
    g.rotation.y = spec.yawRad;
    if (spec.era === '2026') {
      modern2026Group.add(g);
    } else {
      allEraGroup.add(g);
    }
  }

  // GTA: San Andreas–style glowing cylindrical ground halos for Safehouses & Garages across Z0..Z7
  const haloGeo = trackGeo(new THREE.CylinderGeometry(5.5, 5.5, 3.2, 20, 1, true));
  haloGeo.translate(0, 1.6, 0);
  for (const spot of CHENNAI_LIVING_SPOTS) {
    const p = chennaiLatLonToMacroWorld(spot.lat, spot.lon, wuPerM);
    const gy = sampleChennaiGroundY(p.x, p.z, wuPerM);
    const mat = trackMat(
      new THREE.MeshBasicMaterial({
        color: spot.colorHex,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    anim.pulsingHalos.push(mat);
    const halo = new THREE.Mesh(haloGeo, mat);
    halo.name = `living_spot_${spot.id}`;
    halo.position.set(p.x, gy + 0.15, p.z);
    allEraGroup.add(halo);
  }

  // U16: Dedicated Traffic Police Pedestal + Umbrella Booths (1 instanced draw call)
  const booths = buildTrafficPoliceBoothPlacements(wuPerM, (bx, bz) =>
    sampleChennaiGroundY(bx, bz, wuPerM)
  );
  const boothGeo = trackGeo(new THREE.CylinderGeometry(1.4, 1.9, 1.6, 10));
  boothGeo.translate(0, 0.8, 0);
  const boothMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xeef2ff, roughness: 0.45 }));
  const trafficBoothInst = new THREE.InstancedMesh(boothGeo, boothMat, booths.length);
  trafficBoothInst.name = 'chennai_traffic_police_booths';
  const dummy = new THREE.Object3D();
  for (let i = 0; i < booths.length; i++) {
    const b = booths[i];
    dummy.position.set(b.x, b.y, b.z);
    dummy.rotation.set(0, b.yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    trafficBoothInst.setMatrixAt(i, dummy.matrix);
  }
  trafficBoothInst.instanceMatrix.needsUpdate = true;
  trafficBoothInst.computeBoundingSphere();

  return {
    allEraGroup,
    modern2026Group,
    trafficBoothInst,
    anim,
    landmarkCount: CHENNAI_DISTRICT_LANDMARKS.length,
  };
}
