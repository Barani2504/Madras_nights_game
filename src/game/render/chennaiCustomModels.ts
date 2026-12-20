import * as THREE from 'three';
import type { ModelRegistry } from './modelRegistry';

/**
 * chennaiCustomModels.ts — Custom GLB Slot Mapper + Composite Three.js Fallbacks for Real Chennai.
 *
 * Places the user's compiled `.glb` assets from `public/models/custom/` directly onto real
 * Greater Chennai Corporation landmarks, stations, building corridors, bridges, and live
 * suburban/MRTS trains. Wherever a custom GLB is not yet provided, builds a composite
 * multi-part Three.js `THREE.Group` stand-in tagged with a slot ID in `MISSING_CHENNAI_MODEL_SLOTS`
 * so the user can drop in their own `.glb` models later.
 */

export interface MissingModelSlotDescriptor {
  readonly id: string;
  readonly category: 'landmark' | 'building' | 'foliage' | 'infrastructure' | 'prop';
  readonly label: string;
  readonly usedAt: string;
}

/**
 * Explicit catalog of Chennai assets currently rendered with composite Three.js geometry.
 * Drop a matching GLB into `public/models/custom/` and register it in `custom_manifest.json`
 * to automatically upgrade any slot below.
 */
export const MISSING_CHENNAI_MODEL_SLOTS: readonly MissingModelSlotDescriptor[] = [
  {
    id: 'landmark_marina_lighthouse',
    category: 'landmark',
    label: 'Marina Beach Lighthouse',
    usedAt: 'Marina Beach Promenade (13.04°N, 80.28°E)',
  },
  {
    id: 'landmark_it_glass_tower',
    category: 'building',
    label: 'OMR IT Glass Tower',
    usedAt: 'OMR IT Corridor & Guindy Skyline',
  },
  {
    id: 'landmark_temple_tank',
    category: 'landmark',
    label: 'Stepped Temple Tank (Kulam)',
    usedAt: 'Sri Kapaleeshwarar Temple Courtyard',
  },
  {
    id: 'env_coconut_palm',
    category: 'foliage',
    label: 'Coastal Coconut Palm',
    usedAt: 'Marina Beach, Besant Nagar & Coastline',
  },
  {
    id: 'env_banyan_tree',
    category: 'foliage',
    label: 'Tropical Banyan Tree',
    usedAt: 'Guindy, Parks & Heritage Avenues',
  },
  {
    id: 'env_gulmohar_tree',
    category: 'foliage',
    label: 'Gulmohar Flowering Tree',
    usedAt: 'Egmore, Mylapore & Boulevards',
  },
  {
    id: 'env_neem_tree',
    category: 'foliage',
    label: 'Neem Shade Tree',
    usedAt: 'Residential Streets & Parks',
  },
  {
    id: 'env_chennai_street_lamp',
    category: 'prop',
    label: 'Sodium-Vapor Street Lamp',
    usedAt: 'Arterial Roads & Anna Salai',
  },
  {
    id: 'env_chennai_bus_shelter',
    category: 'prop',
    label: 'MTC Bus Shelter',
    usedAt: 'Arterial Intersections & Stations',
  },
  {
    id: 'env_traffic_signal_gantry',
    category: 'prop',
    label: 'Traffic Signal Cantilever',
    usedAt: 'Major 3+ Way OSM Intersections',
  },
  {
    id: 'env_station_canopy',
    category: 'infrastructure',
    label: 'Suburban Rail Platform Canopy',
    usedAt: '128 Chennai Suburban & MRTS Stations',
  },
] as const;

/** Custom GLBs from `public/models/custom_manifest.json` mapped to real Chennai hero landmarks. */
export const CHENNAI_LANDMARK_GLB_MAP: Readonly<Record<string, string>> = {
  kapaleeshwarar: 'env_hindu_temple',
  egmore: 'env_dao_train_station',
  guindy: 'env_dao_factory',
  george_town: 'env_dao_red',
  omr_corridor: 'env_old_residential',
  marina_beach_real: 'env_dao_m3tv',
};

/** Custom GLB pool used for real Chennai commercial, residential, and heritage street clusters. */
export const CHENNAI_BUILDING_GLB_POOL: readonly string[] = [
  'env_old_residential',
  'env_bld_0',
  'env_bld_1',
  'env_bld_2',
  'env_bld_3',
  'env_bld_4',
  'env_bld_5',
  'env_bld_6',
  'env_bld_7',
  'env_bld_8',
  'env_bld_9',
  'env_dao_shop',
  'env_dao_coffeeshop',
  'env_dao_yellowshop',
  'env_dao_red',
  'env_dao_bankless',
  'env_dao_apothecary',
  'env_dao_abandoned',
  'env_dao_garage',
  'env_dao_gas_station',
  'env_dao_factory',
  'env_dao_water_tower',
];

/** Keywords identifying major Chennai rail hubs that receive the full `env_dao_train_station` GLB. */
export const MAJOR_STATION_HUB_KEYWORDS: readonly string[] = [
  'central',
  'egmore',
  'chennai beach',
  'guindy',
  'mambalam',
  'velachery',
  'thiruvallikeni',
  'chepauk',
  'mylapore',
  'thirumayilai',
  'perambur',
  'saidapet',
  'saint thomas mount',
  'kodambakkam',
  'royapuram',
];

/**
 * Clones a cached custom GLB from `ModelRegistry`, scales it cleanly to a target height (in wu),
 * and grounds its bottom-center pivot flush on Y = 0.
 */
export function instantiateGroundedGlb(
  registry: ModelRegistry | null | undefined,
  assetId: string,
  targetHeightWu: number,
  maxFootprintWu = 260
): THREE.Group | null {
  if (!registry) return null;
  const cached = registry.getCachedAsset(assetId);
  if (!cached) return null;
  const clone = cached.lod0.clone(true);
  clone.name = `chennai_glb_${assetId}`;
  clone.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const m = child as THREE.Mesh;
      m.castShadow = false;
      m.receiveShadow = true;
    }
  });

  const wrapper = new THREE.Group();
  wrapper.name = `chennai_slot_${assetId}`;
  wrapper.add(clone);

  clone.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(clone);
  if (box.isEmpty()) return null;

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  if (!Number.isFinite(size.y) || size.y <= 0.001) return null;
  let s = targetHeightWu / size.y;
  const horizMax = Math.max(size.x, size.z) * s;
  if (horizMax > maxFootprintWu && horizMax > 0.001) {
    s *= maxFootprintWu / horizMax;
  }

  clone.scale.multiplyScalar(s);
  clone.position.set(-center.x * s, -box.min.y * s, -center.z * s);
  wrapper.userData.customAssetId = assetId;
  return wrapper;
}

/** Composite 8-part Three.js Marina Beach Lighthouse (stand-in for missing GLB). */
export function buildMarinaLighthouseFallback(
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T
): { group: THREE.Group; beaconMesh: THREE.Mesh } {
  const grp = new THREE.Group();
  grp.name = 'missing_slot_landmark_marina_lighthouse';
  grp.userData.missingModelSlot = 'landmark_marina_lighthouse';

  const plinthMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc8c0b4, roughness: 0.88, metalness: 0.02 }));
  const redMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc82e36, roughness: 0.48, metalness: 0.08 }));
  const whiteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf2f0eb, roughness: 0.52, metalness: 0.05 }));
  const railMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2a3441, roughness: 0.35, metalness: 0.82 }));
  const glassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xe0f7ff,
      roughness: 0.1,
      metalness: 0.1,
      transparent: true,
      opacity: 0.55,
      clearcoat: 1.0,
    })
  );

  // Base stepped plinth
  const plinth1 = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(36, 40, 12, 12)), plinthMat);
  plinth1.position.y = 6;
  const plinth2 = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(28, 32, 14, 12)), redMat);
  plinth2.position.y = 19;
  grp.add(plinth1, plinth2);

  // Alternating triangular/cylindrical Madras Lighthouse shaft segments
  for (let i = 0; i < 6; i++) {
    const seg = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(18 - i * 1.1, 19.2 - i * 1.1, 24, 12)),
      i % 2 === 0 ? whiteMat : redMat
    );
    seg.position.y = 38 + i * 24;
    grp.add(seg);
  }

  // Gallery deck + dark steel railing
  const deck = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(21, 18, 6, 16)), plinthMat);
  deck.position.y = 172;
  const rail = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(20, 1.2, 6, 20)), railMat);
  rail.rotation.x = Math.PI * 0.5;
  rail.position.y = 180;
  grp.add(deck, rail);

  // Glass lantern room + rotating Fresnel beacon + red dome cap + lightning finial
  const lanternGlass = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(13, 13, 18, 12)), glassMat);
  lanternGlass.position.y = 185;
  const beaconMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(10, 10, 22)),
    trackMat(new THREE.MeshBasicMaterial({ color: 0xfff099 }))
  );
  beaconMesh.position.y = 185;
  const dome = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(13.5, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5)),
    redMat
  );
  dome.position.y = 194;
  const finial = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(2.2, 16, 8)), railMat);
  finial.position.y = 214;
  grp.add(lanternGlass, beaconMesh, dome, finial);

  return { group: grp, beaconMesh };
}

/** Composite 6-part stepped temple tank (Kulam) flanking Sri Kapaleeshwarar Temple GLB. */
export function buildTempleTankFallback(
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T
): THREE.Group {
  const grp = new THREE.Group();
  grp.name = 'missing_slot_landmark_temple_tank';
  grp.userData.missingModelSlot = 'landmark_temple_tank';

  const stoneMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd8cbb6, roughness: 0.85, metalness: 0.02 }));
  const bandMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb94a36, roughness: 0.78, metalness: 0.02 }));
  const waterMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x156f8f, roughness: 0.16, metalness: 0.45 }));

  // Outer striped temple wall rim
  const rim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(220, 10, 220)), stoneMat);
  rim.position.y = 5;
  const step1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(202, 8, 202)), bandMat);
  step1.position.y = 6.2;
  const water = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(180, 2, 180)), waterMat);
  water.position.y = 10.6;

  // Central Neerazhi Mandapam pavilion
  const pBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(34, 6, 34)), stoneMat);
  pBase.position.y = 13;
  const pBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(22, 14, 22)), bandMat);
  pBody.position.y = 23;
  const pRoof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(20, 16, 4)), stoneMat);
  pRoof.rotation.y = Math.PI * 0.25;
  pRoof.position.y = 38;
  grp.add(rim, step1, water, pBase, pBody, pRoof);
  return grp;
}

/** Composite 5-part glass IT tower for OMR IT Corridor skyline (stand-in for missing GLB). */
export function buildItGlassTowerFallback(
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
  accentHex = 0x38bdf8,
  heightWu = 260
): THREE.Group {
  const grp = new THREE.Group();
  grp.name = 'missing_slot_landmark_it_glass_tower';
  grp.userData.missingModelSlot = 'landmark_it_glass_tower';

  const podiumMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.72, metalness: 0.18 }));
  const glassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x1d3f5c,
      emissive: accentHex,
      emissiveIntensity: 0.22,
      roughness: 0.14,
      metalness: 0.75,
      clearcoat: 1.0,
    })
  );
  const finMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.32, metalness: 0.8 }));

  const podium = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(120, 32, 92)), podiumMat);
  podium.position.y = 16;
  const shaft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(86, heightWu, 68)), glassMat);
  shaft.position.y = 32 + heightWu * 0.5;
  const crown = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(92, 16, 74)), finMat);
  crown.position.y = 32 + heightWu + 8;
  const ribL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6, heightWu + 26, 72)), finMat);
  ribL.position.set(-45, 32 + heightWu * 0.5 + 8, 0);
  const ribR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6, heightWu + 26, 72)), finMat);
  ribR.position.set(45, 32 + heightWu * 0.5 + 8, 0);
  grp.add(podium, shaft, crown, ribL, ribR);
  return grp;
}

/** Composite Chennai suburban/MRTS station platform canopy (vaulted roof + platform + glowing sign). */
export function buildStationCanopyParts(
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T
): {
  platformGeo: THREE.BufferGeometry;
  platformMat: THREE.Material;
  roofGeo: THREE.BufferGeometry;
  roofMat: THREE.Material;
  signGeo: THREE.BufferGeometry;
  signMat: THREE.Material;
} {
  // Orient half-cylinder into a horizontal vaulted canopy covering the 86-wu platform along Z
  const roofGeo = trackGeo(new THREE.CylinderGeometry(17, 17, 84, 10, 1, false, 0, Math.PI));
  roofGeo.rotateX(Math.PI * 0.5);
  roofGeo.rotateZ(Math.PI * 0.5);
  roofGeo.scale(1.18, 0.42, 1.0);
  return {
    platformGeo: trackGeo(new THREE.BoxGeometry(40, 6, 88)),
    platformMat: trackMat(new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.86, metalness: 0.06 })),
    roofGeo,
    roofMat: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1e3a5f,
        roughness: 0.36,
        metalness: 0.62,
        side: THREE.DoubleSide,
      })
    ),
    signGeo: trackGeo(new THREE.BoxGeometry(28, 4.8, 2.2)),
    signMat: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xeff6ff,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.55,
        roughness: 0.28,
        metalness: 0.2,
      })
    ),
  };
}

/** Builds a merged-style multi-part street lamp (grounded tapered pole + horizontal overhang arm + glowing head). */
export function buildStreetLampGeometrySet(trackGeo: <T extends THREE.BufferGeometry>(g: T) => T): {
  poleGeo: THREE.BufferGeometry;
  headGeo: THREE.BufferGeometry;
} {
  // Bottom-center pivoted pole (0..26 wu)
  const poleGeo = trackGeo(new THREE.CylinderGeometry(0.65, 1.25, 26, 7));
  poleGeo.translate(0, 13, 0);

  // Horizontal arm + sodium luminaire head offset toward the road (+X)
  const headGeo = trackGeo(new THREE.BoxGeometry(6.4, 1.35, 2.1));
  headGeo.translate(2.8, 26.2, 0);
  return { poleGeo, headGeo };
}

/** Builds multi-part coconut palm geometry pair (curved trunk + 7 arched tropical fronds). */
export function buildCoconutPalmGeos(trackGeo: <T extends THREE.BufferGeometry>(g: T) => T): {
  trunkGeo: THREE.BufferGeometry;
  crownGeo: THREE.BufferGeometry;
} {
  const trunkGeo = trackGeo(new THREE.CylinderGeometry(1.35, 3.0, 40, 7, 3));
  const pos = trunkGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) + 20;
    const t = y / 40;
    // Gentle coastal wind lean characteristic of Marina Beach palms
    pos.setX(i, pos.getX(i) + Math.sin(t * Math.PI * 0.65) * 4.2);
    pos.setY(i, y);
  }
  trunkGeo.computeVertexNormals();

  // Merge 7 drooping arched frond blades into a single draw-call-friendly crown geometry
  const frondPositions: number[] = [];
  const frondIndices: number[] = [];
  const frondCount = 7;
  const segs = 4;
  const leanX = Math.sin(Math.PI * 0.65) * 4.2;
  for (let f = 0; f < frondCount; f++) {
    const az = (f / frondCount) * Math.PI * 2;
    const ca = Math.cos(az);
    const sa = Math.sin(az);
    const rx = -sa;
    const rz = ca;
    const baseIdx = frondPositions.length / 3;
    for (let s = 0; s <= segs; s++) {
      const u = s / segs;
      const dist = 1.2 + u * 21;
      const droopY = 40 + Math.sin(u * Math.PI * 0.72) * 5.2 - u * u * 11.5;
      const halfW = (1 - Math.abs(u - 0.35) * 0.9) * 3.1;
      const cx = leanX + ca * dist;
      const cz = sa * dist;
      frondPositions.push(cx - rx * halfW, droopY, cz - rz * halfW);
      frondPositions.push(cx + rx * halfW, droopY, cz + rz * halfW);
      if (s < segs) {
        const v0 = baseIdx + s * 2;
        frondIndices.push(v0, v0 + 1, v0 + 2, v0 + 1, v0 + 3, v0 + 2);
      }
    }
  }
  const crownGeo = trackGeo(new THREE.BufferGeometry());
  crownGeo.setAttribute('position', new THREE.Float32BufferAttribute(frondPositions, 3));
  crownGeo.setIndex(frondIndices);
  crownGeo.computeVertexNormals();
  return { trunkGeo, crownGeo };
}

/** Builds multi-part broadleaf tree geometry pair (trunk + layered canopy) for banyan, gulmohar & neem. */
export function buildBroadleafTreeGeos(
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  radius: number,
  height: number
): {
  trunkGeo: THREE.BufferGeometry;
  canopyGeo: THREE.BufferGeometry;
} {
  const trunkGeo = trackGeo(new THREE.CylinderGeometry(radius * 0.14, radius * 0.27, height * 0.56, 7));
  trunkGeo.translate(0, height * 0.28, 0);
  const canopyGeo = trackGeo(new THREE.DodecahedronGeometry(radius, 1));
  canopyGeo.scale(1.24, 0.68, 1.16);
  canopyGeo.translate(0, height * 0.72, 0);
  return { trunkGeo, canopyGeo };
}

/** Composite concrete river bridge / flyover fallback spanning Chennai's Cooum, Adyar & Buckingham Canal. */
export function buildRiverBridgeParts(
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T
): {
  deckGeo: THREE.BufferGeometry;
  deckMat: THREE.Material;
  parapetGeo: THREE.BufferGeometry;
  parapetMat: THREE.Material;
  pierGeo: THREE.BufferGeometry;
  pierMat: THREE.Material;
} {
  // Unit-length (1 wu along Z) bridge deck + twin parapet walls + twin piers scaled per crossing
  const deckGeo = trackGeo(new THREE.BoxGeometry(1, 2.2, 1));
  const parapetGeo = trackGeo(new THREE.BoxGeometry(0.1, 2.8, 1));
  const pierGeo = trackGeo(new THREE.CylinderGeometry(3.2, 3.8, 12, 8));
  return {
    deckGeo,
    deckMat: trackMat(
      new THREE.MeshStandardMaterial({ color: 0x565e68, roughness: 0.78, metalness: 0.12 })
    ),
    parapetGeo,
    parapetMat: trackMat(
      new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.72, metalness: 0.08 })
    ),
    pierGeo,
    pierMat: trackMat(
      new THREE.MeshStandardMaterial({ color: 0x7c838b, roughness: 0.88, metalness: 0.05 })
    ),
  };
}

/** Composite Chennai traffic signal mast (vertical pole + horizontal overhang + signal lamp box). */
export function buildTrafficSignalGeos(
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T
): {
  poleGeo: THREE.BufferGeometry;
  lampGeo: THREE.BufferGeometry;
} {
  const poleGeo = trackGeo(new THREE.CylinderGeometry(0.65, 0.95, 19, 6));
  poleGeo.translate(0, 9.5, 0);
  const lampGeo = trackGeo(new THREE.BoxGeometry(5.6, 2.1, 1.8));
  lampGeo.translate(2.4, 18.2, 0);
  return { poleGeo, lampGeo };
}

/** Deterministic PRNG helper shared by city dressing passes. */
export function deterministicSeed(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}
