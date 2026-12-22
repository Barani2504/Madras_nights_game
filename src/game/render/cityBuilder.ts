import * as THREE from 'three';
import type { BuildingRect, DistrictId, StreetLamp } from '../types';
import {
  BAY_EAST_X,
  SEA_START_Y,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../worldData';

const CORE_BUILDINGS: readonly BuildingRect[] = [];
const CORE_STREET_LAMPS: readonly StreetLamp[] = [];
import { getGroundHeight } from '../world/terrainHeight';
import { legacyToWorldX } from '../world/worldCoords';
import type { ThreeMaterialLibrary } from './threeMaterials';

export type MadrasBuildingTypology =
  | 'indo_saracenic'
  | 'lic_tower'
  | 'temple_gopuram'
  | 'cinema_hall'
  | 'warehouse'
  | 'apartment'
  | 'shophouse';

export interface MadrasCityAdditions {
  crowInstanced: THREE.InstancedMesh | null;
  crowOrbitData: Array<{ cx: number; cz: number; radius: number; height: number; speed: number; phase: number }>;
  beaconLightMat: THREE.MeshStandardMaterial | null;
  farHorizonGroup: THREE.Group;
  typologyCounts: Record<MadrasBuildingTypology, number>;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

/**
 * Classifies each Marina Coast building into an authentic 1987 Madras architectural typology
 * using deterministic metadata & district heuristics so all 67 existing building IDs stay intact
 * while gaining rich period silhouettes (domes, LIC skyline tower, gopuram, cinema hoardings, chajjas).
 */
export function classifyMadrasBuilding(b: BuildingRect, index: number): MadrasBuildingTypology {
  const lbl = `${b.label ?? ''} ${b.neonSign?.text ?? ''} ${b.id}`.toLowerCase();

  if (lbl.includes('cinema') || lbl.includes('theatre') || lbl.includes('regal') || lbl.includes('studio')) {
    return 'cinema_hall';
  }
  if (
    lbl.includes('prison') ||
    lbl.includes('jail') ||
    lbl.includes('police') ||
    lbl.includes('port office') ||
    lbl.includes('court') ||
    lbl.includes('exchange')
  ) {
    return 'indo_saracenic';
  }
  if (
    lbl.includes('temple') ||
    lbl.includes('kovil') ||
    (b.district === 'mylapore' && b.isLandmark && b.w >= 180)
  ) {
    return 'temple_gopuram';
  }
  if (
    b.district === 't_nagar' &&
    b.heightOffset >= 16 &&
    b.w >= 160 &&
    !lbl.includes('cinema')
  ) {
    return 'lic_tower';
  }
  if (
    (b.district === 'george_town' || b.district === 'harbour') &&
    (lbl.includes('warehouse') || lbl.includes('dock') || lbl.includes('godown') || lbl.includes('shed') || index % 3 === 0)
  ) {
    return 'warehouse';
  }
  if (b.heightOffset >= 20 || (b.w >= 280 && b.h >= 150)) {
    return 'apartment';
  }
  return 'shophouse';
}

/**
 * Builds rich 1987 Madras architectural overlays, landmarks, street furniture, catenary electric wires,
 * beach kattumaram fishing catamarans, far-horizon skyline, and circling coastal crows.
 * All geometries and materials are registered through trackGeo/trackMat for leak-free disposal.
 */
export function buildMadrasArchitecturalDetails(
  scene: THREE.Scene,
  materials: ThreeMaterialLibrary,
  castShadow: boolean,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T
): MadrasCityAdditions {
  const typologyCounts: Record<MadrasBuildingTypology, number> = {
    indo_saracenic: 0,
    lic_tower: 0,
    temple_gopuram: 0,
    cinema_hall: 0,
    warehouse: 0,
    apartment: 0,
    shophouse: 0,
  };

  // Shared PBR architectural accent materials
  const indoRedMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x8f392c, roughness: 0.78, metalness: 0.04 })
  );
  const indoCreamMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xd9cbb2, roughness: 0.72, metalness: 0.03 })
  );
  const domeBrassMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xc99c46, roughness: 0.34, metalness: 0.82 })
  );
  const chajjaMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x767d82, roughness: 0.85, metalness: 0.05 })
  );
  const ironRailingMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x262d33, roughness: 0.5, metalness: 0.72 })
  );
  const tinRoofMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x616c73, roughness: 0.62, metalness: 0.52 })
  );
  const gopuramTierMats = [
    trackMat(new THREE.MeshStandardMaterial({ color: 0xc26c48, roughness: 0.76, metalness: 0.04 })),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xd4a45a, roughness: 0.74, metalness: 0.04 })),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x4b878c, roughness: 0.74, metalness: 0.04 })),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xa64d56, roughness: 0.76, metalness: 0.04 })),
  ];
  const licConcreteMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xbec5c9, roughness: 0.66, metalness: 0.08 })
  );
  const beaconLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff2b3c,
      emissive: 0xff1e2d,
      emissiveIntensity: 2.6,
      roughness: 0.2,
    })
  );

  // Reusable LatheGeometry for Indo-Saracenic onion/ribbed domes
  const domeProfile: THREE.Vector2[] = [
    new THREE.Vector2(0.01, 24),
    new THREE.Vector2(2.2, 21),
    new THREE.Vector2(7.5, 17.5),
    new THREE.Vector2(13.5, 13.5),
    new THREE.Vector2(16.8, 8.2),
    new THREE.Vector2(16.2, 3.0),
    new THREE.Vector2(14.6, 0),
  ];
  const domeGeo = trackGeo(new THREE.LatheGeometry(domeProfile, 16));
  const finialGeo = trackGeo(new THREE.CylinderGeometry(0.4, 1.5, 9, 8));
  finialGeo.translate(0, 28, 0);

  // Instanced arrays for chajja sunshades, rooftop Doordarshan Yagi TV antennas, and balconies
  const chajjaMatrices: THREE.Matrix4[] = [];
  const antennaPositions: Array<{ x: number; y: number; z: number; rotY: number }> = [];
  const balconyMatrices: THREE.Matrix4[] = [];
  const hoardingPlacements: Array<{ b: BuildingRect; h: number }> = [];

  let licBuilt = false;
  let gopuramBuilt = false;

  CORE_BUILDINGS.forEach((b, idx) => {
    let typo = classifyMadrasBuilding(b, idx);
    // Guarantee at most ONE LIC-style skyline anchor tower (tallest building in 1987 Madras)
    if (typo === 'lic_tower') {
      if (licBuilt) typo = 'apartment';
      else licBuilt = true;
    }
    if (typo === 'temple_gopuram') {
      if (gopuramBuilt) typo = 'indo_saracenic';
      else gopuramBuilt = true;
    }
    typologyCounts[typo]++;
    // Core buildings (except lighthouse) render with full 3D GLB models — skip box overlays
    if (b.id !== 'lighthouse') return;

    const cx = b.x + b.w / 2;
    const cz = b.y + b.h / 2;
    const groundY = getGroundHeight(cx, cz);
    const h = groundY + 82 + b.heightOffset * 4.6;

    if (typo === 'indo_saracenic') {
      // Indo-Saracenic Heritage Crown: red-and-cream parapet drums, central ribbed dome, 4 corner chatri turrets
      const drumGeo = trackGeo(new THREE.CylinderGeometry(18, 19.5, 11, 14));
      const drum = new THREE.Mesh(drumGeo, indoCreamMat);
      drum.position.set(cx, h + 7.5, cz);
      drum.castShadow = castShadow;
      scene.add(drum);

      const domeScale = Math.min(1.45, Math.max(0.85, Math.min(b.w, b.h) / 145));
      const dome = new THREE.Mesh(domeGeo, indoRedMat);
      dome.position.set(cx, h + 12.5, cz);
      dome.scale.setScalar(domeScale);
      dome.castShadow = castShadow;
      scene.add(dome);

      const finial = new THREE.Mesh(finialGeo, domeBrassMat);
      finial.position.set(cx, h + 12.5, cz);
      finial.scale.setScalar(domeScale);
      scene.add(finial);

      // 4 Corner minarets / chatri turrets
      const turretGeo = trackGeo(new THREE.CylinderGeometry(5.2, 6.0, 18, 10));
      const capGeo = trackGeo(new THREE.ConeGeometry(6.8, 10, 10));
      const ox = b.w / 2 - 12;
      const oz = b.h / 2 - 12;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const tMesh = new THREE.Mesh(turretGeo, indoCreamMat);
          tMesh.position.set(cx + sx * ox, h + 10, cz + sz * oz);
          scene.add(tMesh);
          const cMesh = new THREE.Mesh(capGeo, indoRedMat);
          cMesh.position.set(cx + sx * ox, h + 23, cz + sz * oz);
          scene.add(cMesh);
        }
      }
    } else if (typo === 'lic_tower') {
      // 1959 LIC Building-inspired Modernist Skyline Anchor (~14-storey stepped vertical-fin tower)
      const towerW = Math.min(b.w * 0.72, 160);
      const towerD = Math.min(b.h * 0.62, 74);
      const towerH = 168; // Tallest silhouette in the 1987 skyline
      const shaftGeo = trackGeo(new THREE.BoxGeometry(towerW, towerH, towerD));
      const shaft = new THREE.Mesh(shaftGeo, licConcreteMat);
      shaft.position.set(cx, h + towerH / 2, cz);
      shaft.castShadow = castShadow;
      shaft.receiveShadow = true;
      scene.add(shaft);

      // Iconic vertical concrete brise-soleil sunbreaker fins on North & South faces
      const finCount = Math.max(5, Math.floor(towerW / 18));
      const finGeo = trackGeo(new THREE.BoxGeometry(2.6, towerH - 6, towerD + 5.5));
      for (let fi = 0; fi < finCount; fi++) {
        const fx = cx - towerW / 2 + 10 + (fi / Math.max(1, finCount - 1)) * (towerW - 20);
        const fin = new THREE.Mesh(finGeo, materials.concreteDetailMat);
        fin.position.set(fx, h + towerH / 2, cz);
        scene.add(fin);
      }

      // Cantilevered modernist roof canopy & aviation warning mast
      const crownGeo = trackGeo(new THREE.BoxGeometry(towerW + 14, 7, towerD + 12));
      const crown = new THREE.Mesh(crownGeo, indoCreamMat);
      crown.position.set(cx, h + towerH + 4, cz);
      scene.add(crown);

      const mastGeo = trackGeo(new THREE.CylinderGeometry(0.9, 1.8, 34, 8));
      const mast = new THREE.Mesh(mastGeo, ironRailingMat);
      mast.position.set(cx, h + towerH + 24, cz);
      scene.add(mast);

      const beaconGeo = trackGeo(new THREE.SphereGeometry(3.2, 10, 8));
      const beacon = new THREE.Mesh(beaconGeo, beaconLightMat);
      beacon.position.set(cx, h + towerH + 42, cz);
      scene.add(beacon);
    } else if (typo === 'temple_gopuram') {
      // Mylapore-style Stepped Dravidian Gopuram Tower (6 tapered painted tiers + sala roof + 5 kalasams)
      const baseW = Math.min(b.w * 0.44, 72);
      const baseD = Math.min(b.h * 0.36, 48);
      let curY = h + 2;
      const tiers = 6;
      for (let ti = 0; ti < tiers; ti++) {
        const frac = 1 - ti * 0.135;
        const tw = baseW * frac;
        const td = baseD * frac;
        const th = 14 - ti * 0.8;
        const tierGeo = trackGeo(new THREE.BoxGeometry(tw, th, td));
        const tier = new THREE.Mesh(tierGeo, gopuramTierMats[ti % gopuramTierMats.length]);
        tier.position.set(cx, curY + th / 2, cz);
        tier.castShadow = castShadow;
        scene.add(tier);

        // Tiered miniature cornice band
        const lipGeo = trackGeo(new THREE.BoxGeometry(tw + 3.5, 2.2, td + 3.5));
        const lip = new THREE.Mesh(lipGeo, indoCreamMat);
        lip.position.set(cx, curY + th, cz);
        scene.add(lip);
        curY += th + 1.2;
      }

      // Barrel-vaulted Sala crest + 5 gilded Kalasam finials
      const salaW = baseW * 0.34;
      const salaGeo = trackGeo(new THREE.CylinderGeometry(8.5, 9.5, salaW, 12, 1, false, 0, Math.PI));
      salaGeo.rotateZ(Math.PI / 2);
      const sala = new THREE.Mesh(salaGeo, domeBrassMat);
      sala.position.set(cx, curY + 2, cz);
      scene.add(sala);

      const kalGeo = trackGeo(new THREE.ConeGeometry(1.7, 7.5, 8));
      for (let ki = -2; ki <= 2; ki++) {
        const kal = new THREE.Mesh(kalGeo, domeBrassMat);
        kal.position.set(cx + ki * (salaW * 0.2), curY + 13.5, cz);
        scene.add(kal);
      }
    } else if (typo === 'cinema_hall') {
      // 1987 Madras Cinema Hall: Art-Deco stepped parapet + huge hand-painted Tamil film hoarding!
      const decoGeo = trackGeo(new THREE.BoxGeometry(b.w * 0.52, 18, 12));
      const deco = new THREE.Mesh(decoGeo, indoCreamMat);
      deco.position.set(cx, h + 11, b.y + b.h - 4);
      scene.add(deco);
      hoardingPlacements.push({ b, h });
    } else if (typo === 'warehouse') {
      // Harbour Row Port Godown: pitched corrugated sheet-metal roof + ridge vent
      const ridgeH = 18;
      const shape = new THREE.Shape();
      shape.moveTo(-b.h / 2, 0);
      shape.lineTo(0, ridgeH);
      shape.lineTo(b.h / 2, 0);
      shape.closePath();
      const roofGeo = trackGeo(new THREE.ExtrudeGeometry(shape, { depth: b.w, bevelEnabled: false }));
      roofGeo.rotateY(Math.PI / 2);
      roofGeo.translate(-b.w / 2, 0, 0);
      const roof = new THREE.Mesh(roofGeo, tinRoofMat);
      roof.position.set(cx, h + 1.5, cz);
      roof.castShadow = castShadow;
      scene.add(roof);
    }

    // Add projecting concrete Chajja sunshades & recessed balconies on apartments & shophouses
    if (typo === 'apartment' || typo === 'shophouse') {
      const bHeight = h - groundY;
      const floors = Math.max(1, Math.min(3, Math.floor((bHeight - 28) / 34)));
      for (let fl = 0; fl < floors; fl++) {
        const fy = groundY + 40 + fl * 32;
        if (fy >= h - 8) break;
        // Front & back chajja sunshade ledges
        _dummy.position.set(cx, fy, b.y + b.h + 2.4);
        _dummy.rotation.set(0.14, 0, 0);
        _dummy.scale.set(b.w * 0.88, 1, 1);
        _dummy.updateMatrix();
        chajjaMatrices.push(_dummy.matrix.clone());

        _dummy.position.set(cx, fy, b.y - 2.4);
        _dummy.rotation.set(-0.14, 0, 0);
        _dummy.updateMatrix();
        chajjaMatrices.push(_dummy.matrix.clone());

        if (typo === 'apartment' && b.w >= 140) {
          _dummy.position.set(cx, fy - 7, b.y + b.h + 4.8);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.set(Math.min(64, b.w * 0.34), 1, 1);
          _dummy.updateMatrix();
          balconyMatrices.push(_dummy.matrix.clone());
        }
      }

      // 1987 Doordarshan Yagi TV rooftop antenna on residential/shophouse roofs
      if (idx % 2 === 0) {
        antennaPositions.push({
          x: b.x + 22 + ((idx * 37) % Math.max(20, b.w - 44)),
          y: h + 3,
          z: b.y + 22 + ((idx * 53) % Math.max(20, b.h - 44)),
          rotY: (idx * 1.13) % (Math.PI * 2),
        });
      }
    }
  });

  // Instanced Chajja concrete sunshades (1 draw call for entire city!)
  if (chajjaMatrices.length > 0) {
    const chGeo = trackGeo(new THREE.BoxGeometry(1, 1.7, 6.2));
    const chInst = new THREE.InstancedMesh(chGeo, chajjaMat, chajjaMatrices.length);
    chajjaMatrices.forEach((m, i) => chInst.setMatrixAt(i, m));
    chInst.instanceMatrix.needsUpdate = true;
    chInst.computeBoundingSphere();
    scene.add(chInst);
  }

  // Instanced Balcony iron railings (1 draw call)
  if (balconyMatrices.length > 0) {
    const balGeo = trackGeo(new THREE.BoxGeometry(1, 7.5, 9.5));
    const balInst = new THREE.InstancedMesh(balGeo, ironRailingMat, balconyMatrices.length);
    balconyMatrices.forEach((m, i) => balInst.setMatrixAt(i, m));
    balInst.instanceMatrix.needsUpdate = true;
    balInst.computeBoundingSphere();
    scene.add(balInst);
  }

  // Instanced 1987 Doordarshan Rooftop TV Yagi Antennas (2 draw calls: masts + crossbars)
  if (antennaPositions.length > 0) {
    const mastGeo = trackGeo(new THREE.CylinderGeometry(0.45, 0.7, 26, 6));
    mastGeo.translate(0, 13, 0);
    const barGeo = trackGeo(new THREE.BoxGeometry(14, 0.55, 0.55));
    barGeo.translate(0, 23, 0);
    const mastInst = new THREE.InstancedMesh(mastGeo, ironRailingMat, antennaPositions.length);
    const barInst = new THREE.InstancedMesh(barGeo, ironRailingMat, antennaPositions.length);
    antennaPositions.forEach((a, i) => {
      _dummy.position.set(a.x, a.y, a.z);
      _dummy.rotation.set(0, a.rotY, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      mastInst.setMatrixAt(i, _dummy.matrix);
      barInst.setMatrixAt(i, _dummy.matrix);
    });
    mastInst.instanceMatrix.needsUpdate = true;
    barInst.instanceMatrix.needsUpdate = true;
    mastInst.computeBoundingSphere();
    barInst.computeBoundingSphere();
    scene.add(mastInst, barInst);
  }

  // Hand-Painted 1987 Madras Cinema Hoardings (iconic towering billboards above cinema halls)
  hoardingPlacements.slice(0, 4).forEach(({ b, h }, idx) => {
    const titleList = [
      { title: 'MARINA KING', sub: 'மரீனா கிங் · 100 DAYS', bg: '#7d1e2b', accent: '#ffd166' },
      { title: 'MONSOON FURY', sub: 'பருவமழை · 70MM STEREO', bg: '#163854', accent: '#ff7043' },
      { title: 'HARBOUR DON', sub: 'துறைமுகம் · EASTMANCOLOR', bg: '#261e47', accent: '#00e5ff' },
      { title: 'MIDNIGHT EXPRESS', sub: 'நள்ளிரவு · BLOCKBUSTER', bg: '#4f211a', accent: '#f7c948' },
    ];
    const info = titleList[idx % titleList.length];
    const tex = createHandPaintedHoardingTexture(info.title, info.sub, info.bg, info.accent);
    const boardW = Math.min(138, Math.max(92, b.w * 0.65));
    const boardH = 54;

    const frameMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: tex,
        emissive: 0xffe8c2,
        emissiveMap: tex,
        emissiveIntensity: 0.45,
        roughness: 0.55,
        metalness: 0.05,
      })
    );
    const boardGeo = trackGeo(new THREE.BoxGeometry(boardW, boardH, 3.5));
    const board = new THREE.Mesh(boardGeo, frameMat);
    const cx = b.x + b.w / 2;
    const cz = b.y + b.h - 2;
    board.position.set(cx, h + boardH / 2 + 10, cz);
    scene.add(board);

    // Steel truss legs anchoring hoarding to roof
    const legGeo = trackGeo(new THREE.CylinderGeometry(1.1, 1.3, boardH + 14, 6));
    for (const sx of [-boardW * 0.36, boardW * 0.36]) {
      const leg = new THREE.Mesh(legGeo, ironRailingMat);
      leg.position.set(cx + sx, h + (boardH + 10) / 2, cz - 3);
      scene.add(leg);
    }
  });

  // Harbour Port Dockyard Portal Gantry Cranes (composite truss silhouettes along Harbour Row quay)
  const craneMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xb8522e, roughness: 0.56, metalness: 0.58 })
  );
  const craneTrimMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xd9cbb2, roughness: 0.65, metalness: 0.25 })
  );
  const craneGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x162b3a,
      roughness: 0.12,
      metalness: 0.18,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    })
  );
  const craneCableMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1f252c, roughness: 0.45, metalness: 0.82 })
  );
  const craneLocations = [
    { x: legacyToWorldX(460), z: SEA_START_Y - 38 },
    { x: legacyToWorldX(960), z: SEA_START_Y - 38 },
    { x: legacyToWorldX(1480), z: SEA_START_Y - 38 },
  ];
  const legGeo = trackGeo(new THREE.BoxGeometry(4.2, 86, 4.2));
  const sillBeamGeo = trackGeo(new THREE.BoxGeometry(36, 4.5, 4.8));
  const crossTieGeo = trackGeo(new THREE.BoxGeometry(32, 3.2, 3.2));
  const portalBeamGeo = trackGeo(new THREE.BoxGeometry(4.2, 3.6, 26));
  const boomGeo = trackGeo(new THREE.BoxGeometry(108, 4.6, 5.2));
  const apexGeo = trackGeo(new THREE.CylinderGeometry(1.1, 2.2, 34, 6));
  const guyGeo = trackGeo(new THREE.CylinderGeometry(0.45, 0.45, 62, 5));
  const hoistCableGeo = trackGeo(new THREE.CylinderGeometry(0.35, 0.35, 46, 5));
  const spreaderGeo = trackGeo(new THREE.BoxGeometry(12, 2.2, 24));
  const cabGeo = trackGeo(new THREE.BoxGeometry(15, 11, 13));
  const cabWinGeo = trackGeo(new THREE.BoxGeometry(13, 6.2, 1.2));
  const craneBeaconGeo = trackGeo(new THREE.SphereGeometry(2.0, 8, 6));

  for (const loc of craneLocations) {
    const cg = new THREE.Group();
    cg.position.set(loc.x, getGroundHeight(loc.x, loc.z), loc.z);

    for (const lx of [-14, 14]) {
      for (const lz of [-11, 11]) {
        const leg = new THREE.Mesh(legGeo, craneMat);
        leg.position.set(lx, 43, lz);
        leg.castShadow = castShadow;
        cg.add(leg);
      }
      const pBeam = new THREE.Mesh(portalBeamGeo, craneMat);
      pBeam.position.set(lx, 24, 0);
      const pBeamTop = new THREE.Mesh(portalBeamGeo, craneMat);
      pBeamTop.position.set(lx, 62, 0);
      cg.add(pBeam, pBeamTop);
    }

    for (const lz of [-11, 11]) {
      const sill = new THREE.Mesh(sillBeamGeo, craneMat);
      sill.position.set(0, 2.5, lz);
      const midTie = new THREE.Mesh(crossTieGeo, craneTrimMat);
      midTie.position.set(0, 44, lz);
      const topTie = new THREE.Mesh(crossTieGeo, craneTrimMat);
      topTie.position.set(0, 82, lz);
      cg.add(sill, midTie, topTie);
    }

    // Operator cabin with glazed bay-facing viewport
    const cab = new THREE.Mesh(cabGeo, craneTrimMat);
    cab.position.set(0, 88, 4);
    const cabWin = new THREE.Mesh(cabWinGeo, craneGlassMat);
    cabWin.position.set(0, 89, 10.6);
    cg.add(cab, cabWin);

    // Cantilevered steel jib boom extending out over Harbour Bay + apex mast & guy cables
    const boom = new THREE.Mesh(boomGeo, craneMat);
    boom.position.set(0, 98, 22);
    boom.rotation.set(0, -Math.PI / 2, 0.14);
    boom.castShadow = castShadow;
    cg.add(boom);

    const apex = new THREE.Mesh(apexGeo, craneMat);
    apex.position.set(0, 104, -6);
    cg.add(apex);

    const guy = new THREE.Mesh(guyGeo, craneCableMat);
    guy.position.set(0, 112, 24);
    guy.rotation.x = 1.24;
    cg.add(guy);

    // Hoist cables & container spreader suspended out over quay apron
    for (const hx of [-3.8, 3.8]) {
      const hCable = new THREE.Mesh(hoistCableGeo, craneCableMat);
      hCable.position.set(hx, 79, 48);
      cg.add(hCable);
    }
    const spreader = new THREE.Mesh(spreaderGeo, craneTrimMat);
    spreader.position.set(0, 56, 48);
    cg.add(spreader);

    const cBeacon = new THREE.Mesh(craneBeaconGeo, beaconLightMat);
    cBeacon.position.set(0, 122, -6);
    cg.add(cBeacon);

    scene.add(cg);
  }

  // Note: Crude single-cylinder legacy kattumaram logs removed; Marina Beach slice provides detailed boats.

  // Sagging Catenary Overhead Electric Wires between neighboring core Streetlamps (1 LineSegments draw call)
  if (CORE_STREET_LAMPS.length > 1) {
    const wirePts: number[] = [];
    const maxSpanSq = 460 * 460;
    const segments = 6;
    for (let i = 0; i < CORE_STREET_LAMPS.length; i++) {
      const a = CORE_STREET_LAMPS[i];
      let bestJ = -1;
      let bestDistSq = maxSpanSq;
      for (let j = i + 1; j < CORE_STREET_LAMPS.length; j++) {
        const b = CORE_STREET_LAMPS[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        if (d2 > 60 * 60 && d2 < bestDistSq) {
          bestDistSq = d2;
          bestJ = j;
        }
      }
      if (bestJ >= 0) {
        const b = CORE_STREET_LAMPS[bestJ];
        const ay = getGroundHeight(a.x, a.y) + 44;
        const by = getGroundHeight(b.x, b.y) + 44;
        const sag = Math.min(11, Math.sqrt(bestDistSq) * 0.028);
        for (let s = 0; s < segments; s++) {
          const t0 = s / segments;
          const t1 = (s + 1) / segments;
          const x0 = a.x + (b.x - a.x) * t0;
          const z0 = a.y + (b.y - a.y) * t0;
          const y0 = ay + (by - ay) * t0 - 4 * sag * t0 * (1 - t0);
          const x1 = a.x + (b.x - a.x) * t1;
          const z1 = a.y + (b.y - a.y) * t1;
          const y1 = ay + (by - ay) * t1 - 4 * sag * t1 * (1 - t1);
          wirePts.push(x0, y0, z0, x1, y1, z1);
        }
      }
    }
    if (wirePts.length > 0) {
      const wireGeo = trackGeo(new THREE.BufferGeometry());
      wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wirePts, 3));
      const wireMat = trackMat(
        new THREE.LineBasicMaterial({ color: 0x1e252c, transparent: true, opacity: 0.72 })
      );
      const wires = new THREE.LineSegments(wireGeo, wireMat);
      scene.add(wires);
    }
  }

  // Organic Chennai City Perimeter: Rolling St. Thomas Mount / Pallavaram Foothills,
  // Curved Suburban Skyline Clusters & Dense Tropical Treeline Belt (replaces boxy walls)
  const farHorizonGroup = new THREE.Group();
  farHorizonGroup.name = 'chennai_organic_perimeter';

  // 1) Rolling upland hill mounds arcing smoothly around West & North inland borders
  const hillGeo = trackGeo(new THREE.IcosahedronGeometry(1, 2));
  const hillMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.94,
      metalness: 0.02,
      flatShading: false,
    })
  );
  const hillSpecs: Array<{ x: number; z: number; sx: number; sy: number; sz: number; hex: number }> = [];
  for (let i = 0; i < 24; i++) {
    const t = i / 23;
    const zPos = -400 + t * (WORLD_HEIGHT + 400);
    const wave = Math.sin(t * Math.PI * 3.1) * 420 + Math.cos(t * Math.PI * 5.7) * 180;
    hillSpecs.push({
      x: -1150 - ((i * 211) % 720) + wave * 0.45,
      z: zPos,
      sx: 980 + ((i * 193) % 640),
      sy: 145 + ((i * 67) % 195),
      sz: 920 + ((i * 157) % 580),
      hex: i % 3 === 0 ? 0x263b30 : i % 3 === 1 ? 0x2d4234 : 0x22342c,
    });
  }
  for (let i = 0; i < 22; i++) {
    const t = i / 21;
    const xPos = -600 + t * (BAY_EAST_X + 600);
    const wave = Math.cos(t * Math.PI * 2.8) * 340 + Math.sin(t * Math.PI * 6.3) * 160;
    // Taper hill height gently down as northern shore approaches the Bay of Bengal
    const coastFade = Math.max(0.28, 1 - Math.max(0, (xPos - BAY_EAST_X * 0.72) / (BAY_EAST_X * 0.45)));
    hillSpecs.push({
      x: xPos,
      z: -1120 - ((i * 179) % 680) + wave * 0.45,
      sx: 920 + ((i * 149) % 620),
      sy: (110 + ((i * 59) % 175)) * coastFade,
      sz: 860 + ((i * 137) % 540),
      hex: i % 3 === 0 ? 0x273c32 : i % 3 === 1 ? 0x2e4135 : 0x20322b,
    });
  }
  const hillInst = new THREE.InstancedMesh(hillGeo, hillMat, hillSpecs.length);
  hillSpecs.forEach((h, i) => {
    _dummy.position.set(h.x, -26 + h.sy * 0.12, h.z);
    _dummy.rotation.set(0, i * 0.87, 0);
    _dummy.scale.set(h.sx, h.sy, h.sz);
    _dummy.updateMatrix();
    hillInst.setMatrixAt(i, _dummy.matrix);
    _color.setHex(h.hex);
    hillInst.setColorAt(i, _color);
  });
  hillInst.instanceMatrix.needsUpdate = true;
  if (hillInst.instanceColor) hillInst.instanceColor.needsUpdate = true;
  hillInst.computeBoundingSphere();
  farHorizonGroup.add(hillInst);

  // 2) Organic scattered low-rise distant suburban skyline pockets (NOT a straight monolith wall)
  const farMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0.05 })
  );
  const farBoxGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const farBlocks: Array<{ x: number; z: number; w: number; h: number; d: number; yaw: number; hex: number }> = [];
  const subColors = [0x313d4a, 0x3b444f, 0x2d3743, 0x424349, 0x35424c];
  // Clustered western Ambattur / Porur / Guindy pockets with breathing green gaps
  for (let c = 0; c < 9; c++) {
    const cz = 1100 + c * 1850 + ((c * 173) % 420);
    if (cz > WORLD_HEIGHT - 1200) continue;
    const cx = -340 - ((c * 241) % 520) - Math.sin(c * 1.1) * 180;
    const count = 4 + (c % 3);
    for (let j = 0; j < count; j++) {
      farBlocks.push({
        x: cx + ((j * 137) % 340) - 170,
        z: cz + ((j * 199) % 520) - 260,
        w: 75 + ((j * 43 + c * 17) % 95),
        h: 36 + ((j * 31 + c * 23) % 72),
        d: 75 + ((j * 53 + c * 13) % 88),
        yaw: ((c * 0.4 + j * 0.25) % 0.6) - 0.3,
        hex: subColors[(c + j) % subColors.length],
      });
    }
  }
  // Clustered northern Ennore / Royapuram / North Madras pockets
  for (let c = 0; c < 9; c++) {
    const cx = 1100 + c * 1780 + ((c * 149) % 380);
    if (cx > BAY_EAST_X - 900) continue;
    const cz = -340 - ((c * 223) % 480) - Math.cos(c * 1.2) * 160;
    const count = 4 + (c % 3);
    for (let j = 0; j < count; j++) {
      farBlocks.push({
        x: cx + ((j * 197) % 520) - 260,
        z: cz + ((j * 131) % 320) - 160,
        w: 80 + ((j * 47 + c * 19) % 95),
        h: 38 + ((j * 37 + c * 29) % 78),
        d: 72 + ((j * 41 + c * 11) % 88),
        yaw: ((c * 0.35 - j * 0.22) % 0.55) - 0.25,
        hex: subColors[(c * 2 + j) % subColors.length],
      });
    }
  }
  if (farBlocks.length > 0) {
    const farInst = new THREE.InstancedMesh(farBoxGeo, farMat, farBlocks.length);
    farBlocks.forEach((fb, i) => {
      _dummy.position.set(fb.x, fb.h / 2 - 4, fb.z);
      _dummy.rotation.set(0, fb.yaw, 0);
      _dummy.scale.set(fb.w, fb.h, fb.d);
      _dummy.updateMatrix();
      farInst.setMatrixAt(i, _dummy.matrix);
      _color.setHex(fb.hex);
      farInst.setColorAt(i, _color);
    });
    farInst.instanceMatrix.needsUpdate = true;
    if (farInst.instanceColor) farInst.instanceColor.needsUpdate = true;
    farInst.computeBoundingSphere();
    farHorizonGroup.add(farInst);
  }

  // 3) Lush tropical perimeter canopy treeline belt blending city grid into hills
  const canopyGeo = trackGeo(new THREE.DodecahedronGeometry(1, 1));
  const canopyMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.90, metalness: 0.02 })
  );
  const canopySpots: Array<{ x: number; z: number; sx: number; sy: number; sz: number; hex: number }> = [];
  const treeHexes = [0x1f4529, 0x285432, 0x1a3b24, 0x2e5c34, 0x224b2e];
  for (let i = 0; i < 64; i++) {
    const t = i / 63;
    const z = -120 + t * (WORLD_HEIGHT - 120);
    const wave = Math.sin(t * 14.5) * 140;
    canopySpots.push({
      x: -110 - ((i * 73) % 280) + wave,
      z,
      sx: 72 + ((i * 31) % 68),
      sy: 44 + ((i * 19) % 42),
      sz: 72 + ((i * 29) % 64),
      hex: treeHexes[i % treeHexes.length],
    });
  }
  for (let i = 0; i < 64; i++) {
    const t = i / 63;
    const x = -120 + t * (BAY_EAST_X + 180);
    const wave = Math.cos(t * 13.8) * 130;
    canopySpots.push({
      x,
      z: -110 - ((i * 67) % 260) + wave,
      sx: 74 + ((i * 37) % 66),
      sy: 42 + ((i * 23) % 40),
      sz: 70 + ((i * 31) % 60),
      hex: treeHexes[(i + 2) % treeHexes.length],
    });
  }
  const canopyInst = new THREE.InstancedMesh(canopyGeo, canopyMat, canopySpots.length);
  canopySpots.forEach((tr, i) => {
    _dummy.position.set(tr.x, tr.sy * 0.42 - 2, tr.z);
    _dummy.rotation.set(0, i * 1.13, 0);
    _dummy.scale.set(tr.sx, tr.sy, tr.sz);
    _dummy.updateMatrix();
    canopyInst.setMatrixAt(i, _dummy.matrix);
    _color.setHex(tr.hex);
    canopyInst.setColorAt(i, _color);
  });
  canopyInst.instanceMatrix.needsUpdate = true;
  if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
  canopyInst.computeBoundingSphere();
  farHorizonGroup.add(canopyInst);

  // Extended inland coastal basin floor plane so far horizon blends smoothly under fog
  const skirtGeo = trackGeo(new THREE.PlaneGeometry(WORLD_WIDTH + 14000, WORLD_HEIGHT + 14000));
  skirtGeo.rotateX(-Math.PI / 2);
  const skirtMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1b2926, roughness: 0.96, metalness: 0.02 })
  );
  const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
  skirtMesh.position.set(WORLD_WIDTH * 0.40, -26, WORLD_HEIGHT * 0.40);
  farHorizonGroup.add(skirtMesh);
  scene.add(farHorizonGroup);

  // Ambient Circling Madras Coastal Crows (1 InstancedMesh, 28 animated birds over harbour & beach)
  const crowShape = new THREE.Shape();
  crowShape.moveTo(0, 2.2);
  crowShape.lineTo(5.2, -0.4);
  crowShape.lineTo(1.4, -0.8);
  crowShape.lineTo(0, -2.6);
  crowShape.lineTo(-1.4, -0.8);
  crowShape.lineTo(-5.2, -0.4);
  crowShape.closePath();
  const crowGeo = trackGeo(new THREE.ShapeGeometry(crowShape));
  crowGeo.rotateX(-Math.PI / 2);
  const crowMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0x10141a, side: THREE.DoubleSide })
  );
  const crowCount = 28;
  const crowInstanced = new THREE.InstancedMesh(crowGeo, crowMat, crowCount);
  crowInstanced.frustumCulled = false;
  const crowOrbitData: MadrasCityAdditions['crowOrbitData'] = [];
  for (let i = 0; i < crowCount; i++) {
    crowOrbitData.push({
      cx: 600 + ((i * 389) % (BAY_EAST_X - 400)),
      cz: 500 + ((i * 547) % (SEA_START_Y - 300)),
      radius: 90 + ((i * 43) % 180),
      height: 118 + ((i * 29) % 120),
      speed: 0.35 + ((i * 17) % 10) * 0.045,
      phase: (i * 1.37) % (Math.PI * 2),
    });
  }
  scene.add(crowInstanced);

  return {
    crowInstanced,
    crowOrbitData,
    beaconLightMat,
    farHorizonGroup,
    typologyCounts,
  };
}

/**
 * Animates circling Madras coastal crows and the LIC skyline tower aviation beacon (zero GC).
 */
export function updateMadrasCityAmbient(
  additions: MadrasCityAdditions,
  worldTime: number,
  nightStrength: number
): void {
  if (additions.beaconLightMat) {
    const pulse = Math.sin(worldTime * 3.8) > 0.15 ? 1 : 0.18;
    additions.beaconLightMat.emissiveIntensity = (0.6 + nightStrength * 2.4) * pulse;
  }

  if (additions.crowInstanced) {
    const list = additions.crowOrbitData;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      const a = worldTime * c.speed + c.phase;
      const x = c.cx + Math.cos(a) * c.radius;
      const z = c.cz + Math.sin(a) * c.radius;
      const y = c.height + Math.sin(worldTime * 2.4 + c.phase) * 5;
      const flap = 0.72 + Math.sin(worldTime * 11 + c.phase) * 0.28;
      _dummy.position.set(x, y, z);
      _dummy.rotation.set(0, -a, Math.sin(worldTime * 11 + c.phase) * 0.22);
      _dummy.scale.set(1.15, flap, 1.15);
      _dummy.updateMatrix();
      additions.crowInstanced.setMatrixAt(i, _dummy.matrix);
    }
    additions.crowInstanced.instanceMatrix.needsUpdate = true;
  }
}

function createHandPaintedHoardingTexture(
  title: string,
  sub: string,
  bgHex: string,
  accentHex: string
): THREE.CanvasTexture {
  const w = 512;
  const h = 224;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Warm dramatic sunburst gradient typical of 1980s Madras hand-painted cut-out hoardings
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, bgHex);
    g.addColorStop(0.55, '#191421');
    g.addColorStop(1, '#3b151e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Bold painted rays
    ctx.save();
    ctx.translate(120, h * 0.55);
    ctx.fillStyle = 'rgba(255, 209, 102, 0.14)';
    for (let i = 0; i < 12; i++) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 260, i * 0.52, i * 0.52 + 0.2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Stylized hero silhouette on left side of poster
    ctx.fillStyle = '#0e0b14';
    ctx.beginPath();
    ctx.arc(102, 74, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(46, h);
    ctx.lineTo(66, 114);
    ctx.lineTo(142, 114);
    ctx.lineTo(164, h);
    ctx.closePath();
    ctx.fill();

    // Gold border trim
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    // Painted title typography
    ctx.fillStyle = '#0c0910';
    ctx.font = 'bold 46px Impact, sans-serif';
    ctx.fillText(title, 178, 108);
    ctx.fillStyle = accentHex;
    ctx.fillText(title, 174, 104);

    ctx.fillStyle = '#f2ede4';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(sub, 176, 148);

    ctx.fillStyle = '#ff6b4a';
    ctx.font = 'bold 14px monospace';
    ctx.fillText('70MM CINEMASCOPE · MARINA FILM STREET · CHENNAI', 176, 184);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
