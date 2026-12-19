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

/** Composite 5-part Chennai suburban/MRTS station platform canopy (stand-in for missing GLBs). */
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
  return {
    platformGeo: trackGeo(new THREE.BoxGeometry(38, 6, 86)),
    platformMat: trackMat(new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.86, metalness: 0.06 })),
    roofGeo: trackGeo(new THREE.CylinderGeometry(18, 22, 82, 6, 1, false, 0, Math.PI)),
    roofMat: trackMat(new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.38, metalness: 0.65 })),
    signGeo: trackGeo(new THREE.BoxGeometry(28, 4.5, 2.2)),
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

/** Builds a merged-style multi-part street lamp (tapered pole + curved arm + sodium head). */
export function buildStreetLampGeometrySet(trackGeo: <T extends THREE.BufferGeometry>(g: T) => T): {
  poleGeo: THREE.BufferGeometry;
  headGeo: THREE.BufferGeometry;
} {
  return {
    poleGeo: trackGeo(new THREE.CylinderGeometry(0.85, 1.45, 28, 6)),
    headGeo: trackGeo(new THREE.BoxGeometry(4.2, 1.8, 2.6)),
  };
}

/** Builds multi-part coconut palm geometry pair (trunk + splayed crown frond disc). */
export function buildCoconutPalmGeos(trackGeo: <T extends THREE.BufferGeometry>(g: T) => T): {
  trunkGeo: THREE.BufferGeometry;
  crownGeo: THREE.BufferGeometry;
} {
  const trunkGeo = trackGeo(new THREE.CylinderGeometry(1.6, 3.2, 42, 6));
  trunkGeo.translate(0, 21, 0);

  const crownGeo = trackGeo(new THREE.ConeGeometry(19, 14, 7, 1, true));
  crownGeo.rotateX(Math.PI);
  crownGeo.translate(0, 42, 0);
  return { trunkGeo, crownGeo };
}

/** Builds multi-part broadleaf tree geometry pair (trunk + canopy) for banyan, gulmohar & neem. */
export function buildBroadleafTreeGeos(
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  radius: number,
  height: number
): {
  trunkGeo: THREE.BufferGeometry;
  canopyGeo: THREE.BufferGeometry;
} {
  const trunkGeo = trackGeo(new THREE.CylinderGeometry(radius * 0.14, radius * 0.26, height * 0.55, 6));
  trunkGeo.translate(0, height * 0.275, 0);
  const canopyGeo = trackGeo(new THREE.DodecahedronGeometry(radius, 1));
  canopyGeo.scale(1.18, 0.72, 1.12);
  canopyGeo.translate(0, height * 0.72, 0);
  return { trunkGeo, canopyGeo };
}

/** Deterministic PRNG helper shared by city dressing passes. */
export function deterministicSeed(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}
