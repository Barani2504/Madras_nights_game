import * as THREE from 'three';
import type { BuildingRect } from '../types';
import type { RoadSegment } from '../worldData';
import { BAY_EAST_X, SEA_START_Y } from '../worldData';

const BUILDINGS: readonly BuildingRect[] = [];
const ROADS: readonly RoadSegment[] = [];
import { getGroundHeight } from '../world/terrainHeight';
import { legacyToWorldX, legacyToWorldY } from '../world/worldCoords';
import { CameraPropOccluder, patchCameraDitherFade } from './cameraOcclusion';

/**
 * 1987 Madras Street Life & Animated Ambient Props (Phase 2.7 & 4.4)
 *
 * Adds authentic period street-level details safely positioned off roads & buildings:
 *  - Roadside Tea Stalls (Chai Kadai) with corrugated awnings, wooden counters, brass samovar & glowing bulb
 *  - Pallavan Transport Bus Stops along major avenues
 *  - Stray Madras Zebu Cows peacefully resting/grazing near bazaar corners & beach promenade
 *  - Colorful paper kites fluttering high above Marina Beach sand
 *
 * All geometry & materials are tracked via trackGeo/trackMat for clean GPU disposal.
 */

export interface MadrasStreetLifeRig {
  group: THREE.Group;
  kites: Array<{ mesh: THREE.Group; baseX: number; baseY: number; baseZ: number; phase: number }>;
  cowTails: Array<{ mesh: THREE.Object3D; phase: number }>;
  teaBulbMat: THREE.MeshStandardMaterial;
  tallPropOccluders: CameraPropOccluder[];
  counts: {
    teaStalls: number;
    busStops: number;
    cows: number;
    kites: number;
  };
}

export function isSpotClearOfRoadsAndBuildings(x: number, z: number, pad = 18): boolean {
  for (let i = 0; i < BUILDINGS.length; i++) {
    const b = BUILDINGS[i];
    if (x >= b.x - pad && x <= b.x + b.w + pad && z >= b.y - pad && z <= b.y + b.h + pad) {
      return false;
    }
  }
  for (let i = 0; i < ROADS.length; i++) {
    const r = ROADS[i];
    if (x >= r.x - pad && x <= r.x + r.w + pad && z >= r.y - pad && z <= r.y + r.h + pad) {
      return false;
    }
  }
  return true;
}

export function buildMadrasStreetLife(
  scene: THREE.Scene,
  castShadow: boolean,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T
): MadrasStreetLifeRig {
  const group = new THREE.Group();
  group.name = 'madras_street_life';

  // Shared PBR materials (tall shelter/stall materials patched for Stage 2 camera dither-clip fade)
  const woodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6b4426, roughness: 0.85, metalness: 0.04 }));
  const tinMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x63717a, roughness: 0.56, metalness: 0.52 }));
  const brassMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd4a446, roughness: 0.28, metalness: 0.86 }));
  const busBlueMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1c4b75, roughness: 0.62, metalness: 0.18 }));
  const busYellowMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe2b23b, roughness: 0.54, metalness: 0.1 }));
  patchCameraDitherFade(woodMat);
  patchCameraDitherFade(tinMat);
  patchCameraDitherFade(busBlueMat);
  patchCameraDitherFade(busYellowMat);
  const tallPropOccluders: CameraPropOccluder[] = [];
  const teaBulbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff0c4,
      emissive: 0xffb84d,
      emissiveIntensity: 1.6,
      roughness: 0.25,
    })
  );
  const cowCreamMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd8cfc2, roughness: 0.88, metalness: 0.02 }));
  const cowBrownMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x7c5338, roughness: 0.88, metalness: 0.02 }));
  const hornMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2c2824, roughness: 0.65, metalness: 0.1 }));

  // Shared sub-geometries
  const counterGeo = trackGeo(new THREE.BoxGeometry(24, 10, 12));
  const awningGeo = trackGeo(new THREE.BoxGeometry(28, 1.4, 18));
  const postGeo = trackGeo(new THREE.CylinderGeometry(0.65, 0.75, 20, 6));
  const samovarGeo = trackGeo(new THREE.CylinderGeometry(2.2, 2.5, 6.2, 10));
  const bulbGeo = trackGeo(new THREE.SphereGeometry(1.1, 8, 6));

  // 1. Roadside Tea Stalls (Chai Kadai) near key Madras junctions
  const teaCandidates: Array<[number, number, number]> = [
    [610, 2610, 0],
    [1380, 1980, Math.PI * 0.5],
    [2240, 1280, Math.PI],
    [3090, 2240, -Math.PI * 0.5],
    [1860, 3260, 0],
    [3540, 1650, Math.PI * 0.5],
    [980, 1090, 0],
    [2760, 3255, Math.PI],
  ];
  let teaStalls = 0;

  for (const [rawX, rawZ, rotY] of teaCandidates) {
    const tx = legacyToWorldX(rawX);
    const tz = legacyToWorldY(rawZ);
    if (!isSpotClearOfRoadsAndBuildings(tx, tz, 10)) continue;
    const stallY = getGroundHeight(tx, tz) + 0.9;
    const stall = new THREE.Group();
    stall.position.set(tx, stallY, tz);
    stall.rotation.y = rotY;
    tallPropOccluders.push({ x: tx, y: stallY, z: tz, radius: 14, height: 22 });

    const counter = new THREE.Mesh(counterGeo, woodMat);
    counter.position.y = 5;
    counter.castShadow = castShadow;
    counter.receiveShadow = true;
    stall.add(counter);

    const awning = new THREE.Mesh(awningGeo, tinMat);
    awning.position.set(0, 20.5, 0);
    awning.rotation.x = 0.14;
    awning.castShadow = castShadow;
    stall.add(awning);

    for (const px of [-11, 11]) {
      for (const pz of [-5.5, 5.5]) {
        const post = new THREE.Mesh(postGeo, woodMat);
        post.position.set(px, 10, pz);
        stall.add(post);
      }
    }

    const samovar = new THREE.Mesh(samovarGeo, brassMat);
    samovar.position.set(-6, 13.1, 0);
    stall.add(samovar);

    const bulb = new THREE.Mesh(bulbGeo, teaBulbMat);
    bulb.position.set(2, 18.4, 2.5);
    stall.add(bulb);

    group.add(stall);
    teaStalls++;
  }

  // 2. Pallavan Transport Bus Stops
  const busBackGeo = trackGeo(new THREE.BoxGeometry(36, 20, 1.4));
  const busRoofGeo = trackGeo(new THREE.BoxGeometry(38, 1.6, 15));
  const busBenchGeo = trackGeo(new THREE.BoxGeometry(30, 1.6, 4.5));
  const busSignGeo = trackGeo(new THREE.BoxGeometry(10, 5.5, 1.2));

  const busCandidates: Array<[number, number, number]> = [
    [1140, 2560, 0],
    [2160, 2560, 0],
    [3220, 2560, 0],
    [1640, 1520, Math.PI],
    [2980, 1520, Math.PI],
    [3920, 2120, Math.PI * 0.5],
  ];
  let busStops = 0;

  for (const [rawX, rawZ, rotY] of busCandidates) {
    const bx = legacyToWorldX(rawX);
    const bz = legacyToWorldY(rawZ);
    if (!isSpotClearOfRoadsAndBuildings(bx, bz, 12)) continue;
    const stopY = getGroundHeight(bx, bz) + 0.9;
    const stop = new THREE.Group();
    stop.position.set(bx, stopY, bz);
    stop.rotation.y = rotY;
    tallPropOccluders.push({ x: bx, y: stopY, z: bz, radius: 18, height: 22 });

    const back = new THREE.Mesh(busBackGeo, busBlueMat);
    back.position.set(0, 10, -6);
    back.castShadow = castShadow;
    stop.add(back);

    const roof = new THREE.Mesh(busRoofGeo, tinMat);
    roof.position.set(0, 20.5, 0);
    roof.rotation.x = -0.12;
    roof.castShadow = castShadow;
    stop.add(roof);

    const bench = new THREE.Mesh(busBenchGeo, busYellowMat);
    bench.position.set(0, 4.2, -3.2);
    stop.add(bench);

    const sign = new THREE.Mesh(busSignGeo, busYellowMat);
    sign.position.set(16, 17, 4);
    stop.add(sign);

    group.add(stop);
    busStops++;
  }

  // 3. Stray Madras Zebu Cows (multi-part 3D silhouettes with wagging tails)
  const cowBodyGeo = trackGeo(new THREE.BoxGeometry(16, 8.5, 7.2));
  const cowHumpGeo = trackGeo(new THREE.SphereGeometry(3.1, 8, 6));
  const cowHeadGeo = trackGeo(new THREE.BoxGeometry(5.8, 4.4, 4.2));
  const cowLegGeo = trackGeo(new THREE.CylinderGeometry(0.9, 0.75, 7.5, 6));
  const cowHornGeo = trackGeo(new THREE.ConeGeometry(0.45, 3.2, 5));
  const cowTailGeo = trackGeo(new THREE.CylinderGeometry(0.3, 0.45, 6.2, 5));
  cowTailGeo.translate(0, -3.1, 0);

  const cowSpots: Array<[number, number, number, boolean]> = [
    [840, 3365, 0.4, false],
    [1490, 3370, 2.3, true],
    [2520, 3368, -0.7, false],
    [3480, 3375, 1.6, true],
    [4185, 1280, -1.2, false],
    [4182, 2320, 0.8, true],
    [760, 1340, 0.2, false],
    [2060, 960, 2.6, true],
  ];
  const cowTails: Array<{ mesh: THREE.Object3D; phase: number }> = [];
  let cows = 0;

  for (let i = 0; i < cowSpots.length; i++) {
    const [rawX, rawZ, rotY, isBrown] = cowSpots[i];
    const cx = legacyToWorldX(rawX);
    const cz = legacyToWorldY(rawZ);
    if (cz < SEA_START_Y - 10 && cx < BAY_EAST_X - 10 && !isSpotClearOfRoadsAndBuildings(cx, cz, 8)) {
      continue;
    }
    const cowMat = isBrown ? cowBrownMat : cowCreamMat;
    const cow = new THREE.Group();
    const groundY = getGroundHeight(cx, cz) + 0.5;
    cow.position.set(cx, groundY, cz);
    cow.rotation.y = rotY;

    const body = new THREE.Mesh(cowBodyGeo, cowMat);
    body.position.set(0, 9.6, 0);
    body.castShadow = castShadow;
    cow.add(body);

    const hump = new THREE.Mesh(cowHumpGeo, cowMat);
    hump.position.set(3.2, 14.2, 0);
    cow.add(hump);

    const head = new THREE.Mesh(cowHeadGeo, cowMat);
    head.position.set(9.4, 11.4, 0);
    head.rotation.z = -0.22;
    cow.add(head);

    for (const hz of [-1.7, 1.7]) {
      const horn = new THREE.Mesh(cowHornGeo, hornMat);
      horn.position.set(9.2, 14.2, hz);
      horn.rotation.x = hz > 0 ? 0.45 : -0.45;
      horn.rotation.z = 0.25;
      cow.add(horn);
    }

    for (const lx of [-5.8, 5.8]) {
      for (const lz of [-2.4, 2.4]) {
        const leg = new THREE.Mesh(cowLegGeo, cowMat);
        leg.position.set(lx, 3.75, lz);
        cow.add(leg);
      }
    }

    const tail = new THREE.Mesh(cowTailGeo, cowMat);
    tail.position.set(-8.1, 11.2, 0);
    cow.add(tail);
    cowTails.push({ mesh: tail, phase: i * 1.43 });

    group.add(cow);
    cows++;
  }

  // 4. Marina Beach Paper Kites drifting in the Bay of Bengal breeze
  const kiteColors = [0xff4b7d, 0xffd166, 0x00e5ff, 0x4be38a, 0xff8c42, 0xc97bff];
  const kiteShape = new THREE.Shape();
  kiteShape.moveTo(0, 6.5);
  kiteShape.lineTo(4.6, 0.8);
  kiteShape.lineTo(0, -7.2);
  kiteShape.lineTo(-4.6, 0.8);
  kiteShape.closePath();
  const kiteGeo = trackGeo(new THREE.ShapeGeometry(kiteShape));
  const kiteStringGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.14, 95, 4));
  kiteStringGeo.translate(0, -47.5, 0);
  const stringMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xe6eff5, transparent: true, opacity: 0.32 })
  );

  const kites: Array<{ mesh: THREE.Group; baseX: number; baseY: number; baseZ: number; phase: number }> = [];
  for (let i = 0; i < 6; i++) {
    const kGroup = new THREE.Group();
    const kMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: kiteColors[i % kiteColors.length],
        emissive: kiteColors[i % kiteColors.length],
        emissiveIntensity: 0.12,
        roughness: 0.6,
        side: THREE.DoubleSide,
      })
    );
    const body = new THREE.Mesh(kiteGeo, kMat);
    body.rotation.x = -0.32;
    kGroup.add(body);

    const str = new THREE.Mesh(kiteStringGeo, stringMat);
    str.rotation.z = 0.25;
    kGroup.add(str);

    const baseX = legacyToWorldX(720 + i * 580);
    const baseZ = SEA_START_Y - 120 + (i % 2) * 38;
    const baseY = getGroundHeight(baseX, baseZ) + 92 + (i % 3) * 26;
    kGroup.position.set(baseX, baseY, baseZ);
    group.add(kGroup);
    kites.push({ mesh: kGroup, baseX, baseY, baseZ, phase: i * 1.17 });
  }

  scene.add(group);
  return {
    group,
    kites,
    cowTails,
    teaBulbMat,
    tallPropOccluders,
    counts: { teaStalls, busStops, cows, kites: kites.length },
  };
}

/**
 * Animates Marina beach kites, stray cow tails, and Chai Kadai evening incandescent glow.
 * Zero per-frame allocations.
 */
export function updateMadrasStreetLife(
  rig: MadrasStreetLifeRig,
  worldTime: number,
  nightLightStrength: number,
  daylight: number
): void {
  // Tea stall hanging bulbs glow warmly at dusk/night
  rig.teaBulbMat.emissiveIntensity = 0.25 + nightLightStrength * 2.2;

  // Beach kites fly brightly in daytime / golden hour and dip gently at night
  const kiteVis = daylight > 0.08;
  for (let i = 0; i < rig.kites.length; i++) {
    const k = rig.kites[i];
    k.mesh.visible = kiteVis;
    if (!kiteVis) continue;
    const t = worldTime * 1.65 + k.phase;
    k.mesh.position.x = k.baseX + Math.sin(t * 0.72) * 14;
    k.mesh.position.y = k.baseY + Math.sin(t * 1.35) * 6.5;
    k.mesh.position.z = k.baseZ + Math.cos(t * 0.58) * 9;
    k.mesh.rotation.z = Math.sin(t * 1.9) * 0.28;
    k.mesh.rotation.y = Math.cos(t * 0.85) * 0.35;
  }

  // Gentle cow tail swish
  for (let i = 0; i < rig.cowTails.length; i++) {
    const ct = rig.cowTails[i];
    ct.mesh.rotation.x = Math.sin(worldTime * 3.2 + ct.phase) * 0.32;
  }
}
