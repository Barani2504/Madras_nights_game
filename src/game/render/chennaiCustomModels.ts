import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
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
  // Note: marina_beach_real intentionally omits env_dao_m3tv (Phase 0/2 Bug #1: stretched monolith on open sand).
  // Note: omr_corridor intentionally preserves its tall reflective glass IT towers!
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
  // Added from user zip archives (optimized pure Python/NumPy pipeline)
  'env_old_bazaar_1',
  'env_old_bazaar_2',
  'env_city_apartment',
  'env_heritage_block_03',
  'env_chennai_water_tank',
];

/** Authentic Chennai / Tamil Nadu buses converted from user zip archives. */
export const CHENNAI_ZIP_BUS_GLB_IDS: readonly string[] = [
  'veh_tn_setc_bus',
  'veh_city_bus',
  'veh_mtc_coach_alt',
];

export interface ChennaiZipPlacementSlot {
  readonly key: string;
  readonly assetId: string;
  readonly label: string;
  readonly lat: number;
  readonly lon: number;
  readonly targetHeightWu: number;
  readonly maxFootWu: number;
  readonly yawRad: number;
  readonly blendMode: 'landmark' | 'building' | 'prop' | 'bridge';
  readonly era: 'both' | '2026';
  readonly onWater?: boolean;
  readonly cullDist: number;
}

/**
 * Real-world WGS-84 Chennai placements for all 13 usable models compiled from the
 * workspace `.zip` archives via `tools/build_zip_models.py`.
 * (`city_roads.zip` and `the_city_within_the_stars.zip` are intentionally skipped.)
 */
export const CHENNAI_ZIP_LANDMARK_SLOTS: readonly ChennaiZipPlacementSlot[] = [
  // Grand hotels (Anna Salai & Nungambakkam — <=48 m so authentic in both 1987 and 2026)
  { key: 'zip_hotel_anna_salai', assetId: 'env_melodia_hotel', label: 'Anna Salai Grand Hotel', lat: 13.0468, lon: 80.2495, targetHeightWu: 64, maxFootWu: 48, yawRad: 0.28, blendMode: 'landmark', era: 'both', cullDist: 4200 },
  { key: 'zip_hotel_nungambakkam', assetId: 'env_melodia_hotel', label: 'Nungambakkam Plaza Hotel', lat: 13.0604, lon: 80.2428, targetHeightWu: 58, maxFootWu: 44, yawRad: 1.52, blendMode: 'landmark', era: 'both', cullDist: 3800 },

  // Tall modern towers (2026 era only — hidden in 1987 classic mode)
  { key: 'zip_tower_omr_perungudi', assetId: 'env_omr_tower', label: 'OMR Perungudi IT Tower', lat: 12.9612, lon: 80.2425, targetHeightWu: 105, maxFootWu: 68, yawRad: 0.08, blendMode: 'landmark', era: '2026', cullDist: 5200 },
  { key: 'zip_tower_omr_thoraipakkam', assetId: 'env_omr_tower', label: 'OMR Thoraipakkam Tech Tower', lat: 12.9395, lon: 80.2368, targetHeightWu: 98, maxFootWu: 64, yawRad: 1.62, blendMode: 'landmark', era: '2026', cullDist: 5200 },
  { key: 'zip_tower_anna_salai_2026', assetId: 'env_omr_tower', label: 'Anna Salai Modern Tower', lat: 13.0585, lon: 80.2582, targetHeightWu: 94, maxFootWu: 60, yawRad: 0.35, blendMode: 'landmark', era: '2026', cullDist: 4800 },

  // CMRL Metro underground portal tunnels (2026 era only)
  { key: 'zip_metro_portal_washermanpet', assetId: 'env_metro_tunnel', label: 'CMRL Washermanpet Portal', lat: 13.1095, lon: 80.2812, targetHeightWu: 24, maxFootWu: 52, yawRad: 0.14, blendMode: 'bridge', era: '2026', cullDist: 3400 },
  { key: 'zip_metro_portal_saidapet', assetId: 'env_metro_tunnel', label: 'CMRL Saidapet Portal', lat: 13.0218, lon: 80.2238, targetHeightWu: 24, maxFootWu: 52, yawRad: 0.42, blendMode: 'bridge', era: '2026', cullDist: 3400 },
  { key: 'zip_metro_portal_central', assetId: 'env_metro_tunnel', label: 'CMRL Central Approach Portal', lat: 13.0812, lon: 80.2738, targetHeightWu: 24, maxFootWu: 52, yawRad: 1.54, blendMode: 'bridge', era: '2026', cullDist: 3400 },

  // Bay of Bengal / Chennai Harbour steamers (grounded at seaLevel)
  { key: 'zip_steamer_harbour', assetId: 'env_harbour_steamer', label: 'Chennai Harbour Steamer', lat: 13.0955, lon: 80.3035, targetHeightWu: 24, maxFootWu: 72, yawRad: 0.15, blendMode: 'prop', era: 'both', onWater: true, cullDist: 5600 },
  { key: 'zip_steamer_marina_horizon', assetId: 'env_harbour_steamer', label: 'Bay of Bengal Coastal Vessel', lat: 13.0480, lon: 80.2980, targetHeightWu: 22, maxFootWu: 68, yawRad: -0.25, blendMode: 'prop', era: 'both', onWater: true, cullDist: 6200 },

  // Iconic Chennai Overhead Water Tanks (OHT) across Z0, Z2, Z4, Z5
  { key: 'zip_oht_tnagar', assetId: 'env_chennai_water_tank', label: 'T. Nagar Overhead Tank', lat: 13.0432, lon: 80.2325, targetHeightWu: 26, maxFootWu: 20, yawRad: 0.0, blendMode: 'prop', era: 'both', cullDist: 2800 },
  { key: 'zip_oht_annanagar', assetId: 'env_chennai_water_tank', label: 'Anna Nagar Overhead Tank', lat: 13.0868, lon: 80.2135, targetHeightWu: 28, maxFootWu: 22, yawRad: 0.7, blendMode: 'prop', era: 'both', cullDist: 2800 },
  { key: 'zip_oht_velachery', assetId: 'env_chennai_water_tank', label: 'Velachery Overhead Tank', lat: 12.9825, lon: 80.2215, targetHeightWu: 26, maxFootWu: 20, yawRad: 1.2, blendMode: 'prop', era: 'both', cullDist: 2800 },
  { key: 'zip_oht_mylapore', assetId: 'env_chennai_water_tank', label: 'Mylapore Overhead Tank', lat: 13.0355, lon: 80.2682, targetHeightWu: 25, maxFootWu: 20, yawRad: 0.35, blendMode: 'prop', era: 'both', cullDist: 2800 },

  // Apartment complexes in Z4 / Z5
  { key: 'zip_apt_annanagar', assetId: 'env_city_apartment', label: 'Anna Nagar Apartments', lat: 13.0842, lon: 80.2078, targetHeightWu: 36, maxFootWu: 48, yawRad: 0.05, blendMode: 'building', era: 'both', cullDist: 3200 },
  { key: 'zip_apt_velachery', assetId: 'env_city_apartment', label: 'Velachery Residency', lat: 12.9788, lon: 80.2175, targetHeightWu: 34, maxFootWu: 46, yawRad: 1.5, blendMode: 'building', era: 'both', cullDist: 3200 },
  { key: 'zip_apt_adyar', assetId: 'env_city_apartment', label: 'Adyar Flats', lat: 13.0052, lon: 80.2562, targetHeightWu: 34, maxFootWu: 46, yawRad: 0.4, blendMode: 'building', era: 'both', cullDist: 3200 },
  { key: 'zip_apt_kilpauk', assetId: 'env_city_apartment', label: 'Kilpauk Terrace Flats', lat: 13.0772, lon: 80.2405, targetHeightWu: 36, maxFootWu: 46, yawRad: -0.1, blendMode: 'building', era: 'both', cullDist: 3200 },

  // Heritage / Old Bazaar blocks in Z1 / Z2 / Z3
  { key: 'zip_bazaar1_georgetown', assetId: 'env_old_bazaar_1', label: 'George Town Bazaar Block', lat: 13.0952, lon: 80.2830, targetHeightWu: 28, maxFootWu: 32, yawRad: 0.0, blendMode: 'building', era: 'both', cullDist: 2800 },
  { key: 'zip_bazaar1_parrys', assetId: 'env_old_bazaar_1', label: 'Parrys Corner Block', lat: 13.0892, lon: 80.2875, targetHeightWu: 28, maxFootWu: 32, yawRad: 1.57, blendMode: 'building', era: 'both', cullDist: 2800 },
  { key: 'zip_bazaar2_mylapore', assetId: 'env_old_bazaar_2', label: 'Mylapore Heritage Row', lat: 13.0342, lon: 80.2712, targetHeightWu: 22, maxFootWu: 42, yawRad: 0.12, blendMode: 'building', era: 'both', cullDist: 2800 },
  { key: 'zip_bazaar2_triplicane', assetId: 'env_old_bazaar_2', label: 'Triplicane Old Block', lat: 13.0582, lon: 80.2748, targetHeightWu: 22, maxFootWu: 42, yawRad: 1.52, blendMode: 'building', era: 'both', cullDist: 2800 },
  { key: 'zip_bazaar2_royapuram', assetId: 'env_old_bazaar_2', label: 'Royapuram Corner Block', lat: 13.1125, lon: 80.2920, targetHeightWu: 22, maxFootWu: 42, yawRad: 0.25, blendMode: 'building', era: 'both', cullDist: 2800 },
  { key: 'zip_heritage3_egmore', assetId: 'env_heritage_block_03', label: 'Egmore Corner Mansion', lat: 13.0762, lon: 80.2602, targetHeightWu: 26, maxFootWu: 30, yawRad: 0.08, blendMode: 'building', era: 'both', cullDist: 2800 },
  { key: 'zip_heritage3_chintadripet', assetId: 'env_heritage_block_03', label: 'Chintadripet Corner Block', lat: 13.0715, lon: 80.2712, targetHeightWu: 26, maxFootWu: 30, yawRad: 1.2, blendMode: 'building', era: 'both', cullDist: 2800 },

  // Authentic Tamil Nadu SETC & MTC Buses stationed at real Chennai transit hubs
  { key: 'zip_bus_setc_cmbt', assetId: 'veh_tn_setc_bus', label: 'SETC Bus (Koyambedu CMBT)', lat: 13.0696, lon: 80.2054, targetHeightWu: 6.4, maxFootWu: 16, yawRad: 0.1, blendMode: 'prop', era: 'both', cullDist: 2400 },
  { key: 'zip_bus_setc_egmore', assetId: 'veh_tn_setc_bus', label: 'SETC Bus (Egmore Stand)', lat: 13.0778, lon: 80.2610, targetHeightWu: 6.4, maxFootWu: 16, yawRad: 1.5, blendMode: 'prop', era: 'both', cullDist: 2400 },
  { key: 'zip_bus_setc_anna_salai', assetId: 'veh_tn_setc_bus', label: 'SETC Bus (Anna Salai)', lat: 13.0585, lon: 80.2562, targetHeightWu: 6.4, maxFootWu: 16, yawRad: 0.35, blendMode: 'prop', era: 'both', cullDist: 2400 },
  { key: 'zip_bus_city_tnagar', assetId: 'veh_city_bus', label: 'MTC City Bus (Pondy Bazaar)', lat: 13.0410, lon: 80.2375, targetHeightWu: 4.5, maxFootWu: 16, yawRad: 1.48, blendMode: 'prop', era: 'both', cullDist: 2400 },
  { key: 'zip_bus_city_marina', assetId: 'veh_city_bus', label: 'MTC City Bus (Marina Stop)', lat: 13.0492, lon: 80.2809, targetHeightWu: 4.5, maxFootWu: 16, yawRad: 0.12, blendMode: 'prop', era: 'both', cullDist: 2400 },
  { key: 'zip_bus_city_guindy', assetId: 'veh_city_bus', label: 'MTC City Bus (Guindy Kathipara)', lat: 13.0080, lon: 80.2035, targetHeightWu: 4.5, maxFootWu: 16, yawRad: 0.55, blendMode: 'prop', era: 'both', cullDist: 2400 },
  { key: 'zip_bus_mtc_adyar', assetId: 'veh_mtc_coach_alt', label: 'MTC Coach (Adyar Depot)', lat: 13.0068, lon: 80.2558, targetHeightWu: 4.8, maxFootWu: 16, yawRad: 0.2, blendMode: 'prop', era: 'both', cullDist: 2400 },
  { key: 'zip_bus_mtc_central', assetId: 'veh_mtc_coach_alt', label: 'MTC Coach (Central Bus Stand)', lat: 13.0815, lon: 80.2752, targetHeightWu: 4.8, maxFootWu: 16, yawRad: 1.55, blendMode: 'prop', era: 'both', cullDist: 2400 },

  // Vice City Easter-egg cameo on Marina Beach Promenade (static unrigged mesh)
  { key: 'zip_cameo_tommy_marina', assetId: 'char_tommy_hero', label: 'Marina Promenade Vice Cameo', lat: 13.0499, lon: 80.2820, targetHeightWu: 2.8, maxFootWu: 3.5, yawRad: -1.45, blendMode: 'prop', era: 'both', cullDist: 900 },
];

/** Street props from `custom_manifest.json` placed along sidewalks, station plazas & yards. */
export const CHENNAI_PROP_GLB_IDS: readonly string[] = [
  'env_dao_phonebox',
  'env_dao_bountyboard',
  'env_dao_generator',
  'env_dao_water_tower',
];

/** Modular bridges & tunnel infrastructure GLBs placed on Chennai arterial corridors. */
export const CHENNAI_INFRA_GLB_IDS: readonly string[] = [
  'env_bridge_arch',
  'env_mod_bridge_straight',
  'env_mod_bridge_short',
  'env_mod_bridge_corner',
  'env_mod_bridge_junction',
  'env_mod_bridge_ramp',
  'env_road_tunnel',
];

/** Railway track & rolling stock GLBs from `custom_manifest.json`. */
export const CHENNAI_RAIL_GLB_IDS: readonly string[] = [
  'env_train_track',
  'env_train_track_yard',
  'env_electric_train',
  'env_train_loco',
  'env_train_coach',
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

export type ChennaiGlbBlendMode =
  | 'building'
  | 'landmark'
  | 'vehicle'
  | 'train'
  | 'bridge'
  | 'prop'
  | 'character';

export interface GroundGlbOptions {
  /** Select `lod1` ONLY when it exists and actually has fewer triangles than `lod0`. */
  preferLighterLod?: boolean;
  /** Y-axis rotation applied inside the wrapper (e.g. `Math.PI / 2` for X-axis bridges). */
  rotationOffsetY?: number;
  /** Optional non-uniform fit dimensions (applied after rotationOffsetY) for spans/tunnels/yards. */
  fitToSize?: { x?: number; y?: number; z?: number };
  /** Tailored PBR material harmonization preset so custom GLBs match Chennai lighting & fog. */
  blendMode?: ChennaiGlbBlendMode;
  /** Adds a subtle grounded contact shadow disc flush on Y = 0.08. */
  addContactShadow?: boolean;
  /** Adds a subtle stone/concrete foundation plinth skirt under buildings/stations/landmarks. */
  addPlinth?: boolean;
  /** Enable real shadow casting for hero foreground assets (cars, officers, close landmarks). */
  castShadow?: boolean;
}

export interface InstantiatedGlbResult {
  group: THREE.Group;
  widthX: number;
  heightY: number;
  lengthZ: number;
  footprintRadius: number;
  emissiveMats: THREE.MeshStandardMaterial[];
}

function harmonizeGlbMaterial(
  mat: THREE.Material,
  blendMode: ChennaiGlbBlendMode,
  emissiveOut: THREE.MeshStandardMaterial[]
): THREE.Material {
  const cloned = mat.clone();
  // Always participate in coastal atmospheric fog so distant GLBs blend smoothly into haze
  (cloned as THREE.Material & { fog?: boolean }).fog = true;

  const std = cloned as THREE.MeshStandardMaterial;
  if (std.map) {
    std.map.colorSpace = THREE.SRGBColorSpace;
  }
  if (std.emissiveMap) {
    std.emissiveMap.colorSpace = THREE.SRGBColorSpace;
  }

  if (std.isMeshStandardMaterial || (std as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) {
    const mName = (std.name || '').toLowerCase();
    const isRealLightSurface =
      Boolean(std.emissiveMap) ||
      /window|lamp|light|neon|sign|glow|screen|bulb|marquee|headlight|taillight|beacon/.test(mName);

    // Clamp harsh dark/blown-out albedo extremes gently toward Chennai sunlit/moonlit atmosphere
    if (std.color) {
      const lum = std.color.r * 0.2126 + std.color.g * 0.7152 + std.color.b * 0.0722;
      if (blendMode === 'building' || blendMode === 'landmark' || blendMode === 'bridge') {
        if (lum > 0.88 && !std.map) {
          std.color.multiplyScalar(0.82);
        } else if (lum < 0.05 && !std.map) {
          std.color.setRGB(0.09, 0.095, 0.11);
        }
        std.roughness = Math.max(0.62, Number.isFinite(std.roughness) ? std.roughness : 0.80);
        std.metalness = Math.min(0.38, Number.isFinite(std.metalness) ? std.metalness : 0.08);
        std.envMapIntensity = blendMode === 'landmark' ? 0.72 : 0.56;
        // CRITICAL: Never apply flat uniform emissive onto solid exterior walls without an emissiveMap
        // (prevents blown-out glowing peach/beige lightbox buildings like "NAILS SALON" at night).
        if (blendMode === 'building' || blendMode === 'landmark') {
          if (isRealLightSurface) {
            if (!std.emissive || (std.emissive.r === 0 && std.emissive.g === 0 && std.emissive.b === 0)) {
              std.emissive = new THREE.Color(0xffd28a);
            }
            std.emissiveIntensity = Math.min(0.42, Number.isFinite(std.emissiveIntensity) ? std.emissiveIntensity : 0.25);
            emissiveOut.push(std);
          } else {
            if (std.emissive) {
              std.emissive.setRGB(0, 0, 0);
            }
            std.emissiveIntensity = 0.0;
          }
        }
      } else if (blendMode === 'vehicle') {
        const isGlassOrLight =
          std.transparent ||
          /glass|window|windshield|lens|beacon/.test(mName);
        std.roughness = Math.max(0.18, Number.isFinite(std.roughness) ? std.roughness : 0.32);
        std.metalness = Math.min(0.88, Number.isFinite(std.metalness) ? std.metalness : 0.45);
        std.envMapIntensity = 1.05;
        if (isGlassOrLight && std.transparent) {
          std.depthWrite = false;
          std.opacity = Math.max(0.28, Math.min(0.72, std.opacity));
          std.side = THREE.DoubleSide;
        } else {
          // Winding repaired at GLB source via tools/fix_vehicle_winding.py; avoid hiding bad normals behind DoubleSide.
          std.transparent = false;
          std.depthWrite = true;
          std.side = THREE.FrontSide;
        }
      } else if (blendMode === 'train') {
        std.roughness = Math.max(0.32, Number.isFinite(std.roughness) ? std.roughness : 0.46);
        std.envMapIntensity = 0.90;
      } else {
        // prop / character
        std.roughness = Math.max(0.50, Number.isFinite(std.roughness) ? std.roughness : 0.72);
        std.envMapIntensity = 0.78;
      }
    }
  }
  return cloned;
}

function createGroundedContactDisc(rx: number, rz: number, opacity = 0.34): THREE.Mesh {
  const geo = new THREE.CircleGeometry(1, 20);
  geo.rotateX(-Math.PI * 0.5);
  const mat = new THREE.MeshBasicMaterial({
    color: 0x050911,
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.scale.set(rx, 1, rz);
  mesh.position.y = 0.08;
  return mesh;
}

/**
 * Full-featured custom GLB instantiator with safe lighter-LOD picking, exact axis rotation,
 * non-uniform span fitting, PBR blending, grounded plinth/contact shadow, and measured bounds.
 */
export function instantiateGroundedGlbDetailed(
  registry: ModelRegistry | null | undefined,
  assetId: string,
  targetHeightWu: number,
  maxFootprintWu = 260,
  options: GroundGlbOptions = {}
): InstantiatedGlbResult | null {
  if (!registry) return null;
  const cached = registry.getCachedAsset(assetId);
  if (!cached) return null;

  // Safely choose LOD1 ONLY when it genuinely has fewer triangles than LOD0
  const meta = registry.getManifestEntry(assetId) as
    | { trianglesLod0?: number; trianglesLod1?: number }
    | undefined;
  const canUseLighterLod1 =
    Boolean(options.preferLighterLod) &&
    Boolean(cached.lod1) &&
    typeof meta?.trianglesLod0 === 'number' &&
    typeof meta?.trianglesLod1 === 'number' &&
    meta.trianglesLod1 > 0 &&
    meta.trianglesLod1 < meta.trianglesLod0;

  const sourceRoot = canUseLighterLod1 && cached.lod1 ? cached.lod1 : cached.lod0;
  let hasSkinned = Boolean(cached.isSkinned);
  if (!hasSkinned) {
    sourceRoot.traverse((obj) => {
      if ((obj as THREE.SkinnedMesh).isSkinnedMesh) hasSkinned = true;
    });
  }
  // CRITICAL: SkinnedMesh GLBs (char_kai, char_police_fuse, char_madras_citizen, char_citizen_b)
  // MUST use SkeletonUtils.clone() — Object3D.clone(true) breaks bone bindings and turns actors invisible!
  const clone = (hasSkinned ? SkeletonUtils.clone(sourceRoot) : sourceRoot.clone(true)) as THREE.Group;
  clone.name = `chennai_glb_${assetId}`;

  const blendMode = options.blendMode ?? 'building';
  const emissiveMats: THREE.MeshStandardMaterial[] = [];

  clone.traverse((child) => {
    if ((child as THREE.SkinnedMesh).isSkinnedMesh) {
      child.frustumCulled = false;
    }
    if ((child as THREE.Mesh).isMesh) {
      const m = child as THREE.Mesh;
      m.castShadow = Boolean(options.castShadow);
      m.receiveShadow = true;
      if (hasSkinned) {
        m.frustumCulled = false;
      }
      if (m.material) {
        if (Array.isArray(m.material)) {
          m.material = m.material.map((sub) => harmonizeGlbMaterial(sub, blendMode, emissiveMats));
        } else {
          m.material = harmonizeGlbMaterial(m.material, blendMode, emissiveMats);
        }
      }
    }
  });

  // Inner pivot rotates the model before measuring bounds so X-axis bridges become Z-axis cleanly
  const oriented = new THREE.Group();
  oriented.name = `chennai_orient_${assetId}`;
  if (options.rotationOffsetY) {
    clone.rotation.y = options.rotationOffsetY;
  }
  oriented.add(clone);

  oriented.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(oriented);
  if (rawBox.isEmpty()) return null;

  const rawSize = new THREE.Vector3();
  const rawCenter = new THREE.Vector3();
  rawBox.getSize(rawSize);
  rawBox.getCenter(rawCenter);

  if (!Number.isFinite(rawSize.y) || rawSize.y <= 0.001) return null;

  let sx = 1;
  let sy = 1;
  let sz = 1;
  if (options.fitToSize) {
    const baseS =
      options.fitToSize.y !== undefined
        ? options.fitToSize.y / rawSize.y
        : targetHeightWu / rawSize.y;
    sy = baseS;
    sx = options.fitToSize.x !== undefined && rawSize.x > 0.001 ? options.fitToSize.x / rawSize.x : baseS;
    sz = options.fitToSize.z !== undefined && rawSize.z > 0.001 ? options.fitToSize.z / rawSize.z : baseS;
  } else {
    let s = targetHeightWu / rawSize.y;
    const horizMax = Math.max(rawSize.x, rawSize.z) * s;
    if (horizMax > maxFootprintWu && horizMax > 0.001) {
      s *= maxFootprintWu / horizMax;
    }
    sx = s;
    sy = s;
    sz = s;
  }

  oriented.scale.set(sx, sy, sz);
  oriented.position.set(-rawCenter.x * sx, -rawBox.min.y * sy, -rawCenter.z * sz);

  const widthX = rawSize.x * sx;
  const heightY = rawSize.y * sy;
  const lengthZ = rawSize.z * sz;
  const footprintRadius = Math.hypot(widthX * 0.5, lengthZ * 0.5);

  const wrapper = new THREE.Group();
  wrapper.name = `chennai_slot_${assetId}`;
  wrapper.add(oriented);

  if (options.addPlinth) {
    // Wide flush foundation apron tucked cleanly below y=0 so GLB buildings root into the flat city plane
    // with zero raised concrete box edge or floating hairline gap.
    const padX = widthX + 4;
    const padZ = lengthZ + 4;
    const plinthGeo = new THREE.BoxGeometry(padX, 3.0, padZ);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0x4f5459,
      roughness: 0.94,
      metalness: 0.02,
      fog: true,
    });
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.y = -1.45;
    plinth.receiveShadow = true;
    wrapper.add(plinth);
  }

  if (options.addContactShadow) {
    const rx = Math.max(2.5, widthX * 0.62);
    const rz = Math.max(2.5, lengthZ * 0.62);
    wrapper.add(createGroundedContactDisc(rx, rz, blendMode === 'vehicle' ? 0.42 : 0.28));
  }

  wrapper.userData.customAssetId = assetId;
  return {
    group: wrapper,
    widthX,
    heightY,
    lengthZ,
    footprintRadius,
    emissiveMats,
  };
}

/**
 * Clones a cached custom GLB from `ModelRegistry`, scales it cleanly to a target height (in wu),
 * and grounds its bottom-center pivot flush on Y = 0.
 */
export function instantiateGroundedGlb(
  registry: ModelRegistry | null | undefined,
  assetId: string,
  targetHeightWu: number,
  maxFootprintWu = 260,
  options?: GroundGlbOptions
): THREE.Group | null {
  return instantiateGroundedGlbDetailed(registry, assetId, targetHeightWu, maxFootprintWu, options)?.group ?? null;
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

/** Deterministic helper creating an alpha-cutout palm frond leaflet CanvasTexture (offline-safe). */
export function createPalmFrondTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, w, h);

  // Central woody rachis / midrib
  const midX = w * 0.5;
  ctx.fillStyle = '#4e6f33';
  ctx.fillRect(midX - 3, 6, 6, h - 10);

  // Layered feathered leaflets along both sides of the frond
  const pairs = 28;
  for (let i = 0; i < pairs; i++) {
    const t = i / (pairs - 1);
    const y = h - 14 - t * (h - 28);
    const envelope = Math.sin(Math.pow(t, 0.72) * Math.PI);
    const leafLen = 14 + envelope * 46;
    const leafW = 4.2 + (1 - t) * 2.4;
    for (const side of [-1, 1]) {
      const shade = i % 3 === 0 ? '#5c8c3e' : i % 2 === 0 ? '#447232' : '#315926';
      ctx.fillStyle = shade;
      ctx.beginPath();
      ctx.moveTo(midX, y + leafW * 0.4);
      ctx.quadraticCurveTo(
        midX + side * leafLen * 0.55,
        y - leafW * 1.15 - t * 8,
        midX + side * leafLen,
        y - 10 - t * 12
      );
      ctx.quadraticCurveTo(
        midX + side * leafLen * 0.52,
        y + leafW * 0.7 - t * 6,
        midX,
        y - leafW * 0.3
      );
      ctx.closePath();
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** Deterministic helper creating an alpha-cutout tropical broadleaf cluster CanvasTexture. */
export function createLeafClusterTexture(isFlowering = false): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, size, size);

  const leafCount = 92;
  for (let i = 0; i < leafCount; i++) {
    const a = i * 2.39996;
    const rad = Math.sqrt((i + 0.5) / leafCount) * (size * 0.42);
    const cx = size * 0.5 + Math.cos(a) * rad + (deterministicSeed(i * 3.1) - 0.5) * 18;
    const cy = size * 0.5 + Math.sin(a) * rad + (deterministicSeed(i * 7.3) - 0.5) * 18;
    const rx = 14 + deterministicSeed(i * 5.7) * 16;
    const ry = 7 + deterministicSeed(i * 2.9) * 8;
    const rot = deterministicSeed(i * 11.1) * Math.PI * 2;
    const edgeFactor = rad / (size * 0.42);
    const r = deterministicSeed(i * 9.3);

    if (isFlowering && r > 0.56) {
      ctx.fillStyle = r > 0.8 ? '#f97316' : r > 0.68 ? '#dc2626' : '#ef4444';
    } else if (edgeFactor > 0.68) {
      ctx.fillStyle = r > 0.5 ? '#c8e0b0' : '#a8cc8a';
    } else if (edgeFactor > 0.35) {
      ctx.fillStyle = r > 0.5 ? '#88b46d' : '#6c9956';
    } else {
      ctx.fillStyle = '#436939';
    }

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** Deterministic helper creating a ringed coconut-palm / tree bark CanvasTexture. */
export function createTreeBarkTexture(ringedPalm = false): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = ringedPalm ? '#76614d' : '#574333';
  ctx.fillRect(0, 0, w, h);

  if (ringedPalm) {
    for (let y = 0; y < h; y += 10) {
      ctx.fillStyle = y % 20 === 0 ? 'rgba(42,30,20,0.42)' : 'rgba(155,134,108,0.28)';
      ctx.fillRect(0, y, w, 3);
      ctx.fillStyle = 'rgba(28,20,12,0.18)';
      ctx.fillRect(0, y + 3, w, 2);
    }
  } else {
    for (let i = 0; i < 65; i++) {
      const x = Math.floor(deterministicSeed(i * 4.7) * w);
      const y = Math.floor(deterministicSeed(i * 8.1) * h);
      const lh = 22 + Math.floor(deterministicSeed(i * 2.3) * 48);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(32,22,14,0.34)' : 'rgba(120,96,72,0.22)';
      ctx.fillRect(x, y, 2 + (i % 3), lh);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function appendTaperedBranchTube(
  positions: number[],
  normals: number[],
  uvs: number[],
  indices: number[],
  pts: ReadonlyArray<[number, number, number, number]>,
  radialSegs = 6,
  vScale = 1
): void {
  const baseIdx = positions.length / 3;
  for (let i = 0; i < pts.length; i++) {
    const [cx, cy, cz, r] = pts[i];
    const v = (i / Math.max(1, pts.length - 1)) * vScale;
    for (let s = 0; s <= radialSegs; s++) {
      const ang = (s / radialSegs) * Math.PI * 2;
      const nx = Math.cos(ang);
      const nz = Math.sin(ang);
      positions.push(cx + nx * r, cy, cz + nz * r);
      normals.push(nx, 0.12, nz);
      uvs.push(s / radialSegs, v);
    }
  }
  const stride = radialSegs + 1;
  for (let i = 0; i < pts.length - 1; i++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = baseIdx + i * stride + s;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
}

/** Builds realistic curved ringed coconut palm (tapered trunk + 13 arched V-bent alpha-cutout fronds with UVs). */
export function buildCoconutPalmGeos(trackGeo: <T extends THREE.BufferGeometry>(g: T) => T): {
  trunkGeo: THREE.BufferGeometry;
  crownGeo: THREE.BufferGeometry;
} {
  const trunkPos: number[] = [];
  const trunkNrm: number[] = [];
  const trunkUv: number[] = [];
  const trunkIdx: number[] = [];
  const segsY = 8;
  const pts: Array<[number, number, number, number]> = [];
  for (let i = 0; i <= segsY; i++) {
    const t = i / segsY;
    const x = Math.sin(t * Math.PI * 0.65) * 4.4;
    const y = t * 42;
    const r = (1 - t * 0.56) * 2.55 + Math.sin(t * Math.PI * 8) * 0.09;
    pts.push([x, y, 0, Math.max(0.85, r)]);
  }
  appendTaperedBranchTube(trunkPos, trunkNrm, trunkUv, trunkIdx, pts, 7, 3);
  const trunkGeo = trackGeo(new THREE.BufferGeometry());
  trunkGeo.setAttribute('position', new THREE.Float32BufferAttribute(trunkPos, 3));
  trunkGeo.setAttribute('normal', new THREE.Float32BufferAttribute(trunkNrm, 3));
  trunkGeo.setAttribute('uv', new THREE.Float32BufferAttribute(trunkUv, 2));
  trunkGeo.setIndex(trunkIdx);
  trunkGeo.computeVertexNormals();

  // Merge 13 arched V-bent alpha-cutout palm fronds in 2 tiers (upper spray + lower drooping skirt)
  const frondPositions: number[] = [];
  const frondUvs: number[] = [];
  const frondIndices: number[] = [];
  const leanX = Math.sin(Math.PI * 0.65) * 4.4;
  const crownY = 41.2;

  const tiers = [
    { count: 6, len: 21, rise: 8.5, droop: 8.2, phase: 0.25, width: 5.2 },
    { count: 7, len: 24, rise: 4.5, droop: 15.8, phase: 0.0, width: 6.2 },
  ];
  const segs = 5;
  for (const tier of tiers) {
    for (let f = 0; f < tier.count; f++) {
      const az = (f / tier.count) * Math.PI * 2 + tier.phase + (deterministicSeed(f * 3.7 + tier.count) - 0.5) * 0.25;
      const ca = Math.cos(az);
      const sa = Math.sin(az);
      const rx = -sa;
      const rz = ca;
      const baseIdx = frondPositions.length / 3;
      for (let s = 0; s <= segs; s++) {
        const u = s / segs;
        const dist = 0.8 + u * tier.len;
        const spineY = crownY + Math.sin(u * Math.PI * 0.62) * tier.rise - u * u * tier.droop;
        const halfW = (0.35 + Math.sin(u * Math.PI * 0.92) * 0.65) * tier.width;
        const vFold = -halfW * 0.24; // V-bent cross section for realistic 3D palm silhouette
        const cx = leanX + ca * dist;
        const cz = sa * dist;
        // Left edge, raised center spine, right edge
        frondPositions.push(cx - rx * halfW, spineY + vFold, cz - rz * halfW);
        frondPositions.push(cx, spineY, cz);
        frondPositions.push(cx + rx * halfW, spineY + vFold, cz + rz * halfW);
        frondUvs.push(0, u, 0.5, u, 1, u);
        if (s < segs) {
          const r0 = baseIdx + s * 3;
          const r1 = r0 + 3;
          frondIndices.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
          frondIndices.push(r0 + 1, r0 + 2, r1 + 1, r0 + 2, r1 + 2, r1 + 1);
        }
      }
    }
  }
  const crownGeo = trackGeo(new THREE.BufferGeometry());
  crownGeo.setAttribute('position', new THREE.Float32BufferAttribute(frondPositions, 3));
  crownGeo.setAttribute('uv', new THREE.Float32BufferAttribute(frondUvs, 2));
  crownGeo.setIndex(frondIndices);
  crownGeo.computeVertexNormals();
  return { trunkGeo, crownGeo };
}

/**
 * Builds realistic branching broadleaf tree geometry pair (NO spheres/dodecahedrons!):
 * - Tapered main trunk splitting into 5 diverging primary limbs
 * - 18 layered irregular crossed alpha-cutout leaf-cluster cards at branch tips
 */
export function buildBroadleafTreeGeos(
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  radius: number,
  height: number
): {
  trunkGeo: THREE.BufferGeometry;
  canopyGeo: THREE.BufferGeometry;
} {
  const tPos: number[] = [];
  const tNrm: number[] = [];
  const tUv: number[] = [];
  const tIdx: number[] = [];

  // Main gnarled trunk (0 .. 0.48 * height)
  appendTaperedBranchTube(
    tPos, tNrm, tUv, tIdx,
    [
      [0, 0, 0, radius * 0.24],
      [radius * 0.04, height * 0.18, -radius * 0.02, radius * 0.16],
      [-radius * 0.03, height * 0.36, radius * 0.03, radius * 0.13],
      [0, height * 0.48, 0, radius * 0.10],
    ],
    6,
    2
  );

  const tips: Array<[number, number, number]> = [[0, height * 0.78, 0]];
  const limbCount = 5;
  for (let b = 0; b < limbCount; b++) {
    const az = (b / limbCount) * Math.PI * 2 + (deterministicSeed(b * 4.1 + radius) - 0.5) * 0.35;
    const reach = radius * (0.58 + deterministicSeed(b * 7.7) * 0.26);
    const tipY = height * (0.58 + deterministicSeed(b * 2.9) * 0.2);
    const tx = Math.cos(az) * reach;
    const tz = Math.sin(az) * reach;
    appendTaperedBranchTube(
      tPos, tNrm, tUv, tIdx,
      [
        [0, height * 0.38, 0, radius * 0.095],
        [tx * 0.55, (height * 0.38 + tipY) * 0.54, tz * 0.55, radius * 0.06],
        [tx, tipY, tz, radius * 0.035],
      ],
      5,
      1.5
    );
    tips.push([tx, tipY + radius * 0.18, tz]);
  }

  const trunkGeo = trackGeo(new THREE.BufferGeometry());
  trunkGeo.setAttribute('position', new THREE.Float32BufferAttribute(tPos, 3));
  trunkGeo.setAttribute('normal', new THREE.Float32BufferAttribute(tNrm, 3));
  trunkGeo.setAttribute('uv', new THREE.Float32BufferAttribute(tUv, 2));
  trunkGeo.setIndex(tIdx);
  trunkGeo.computeVertexNormals();

  // Layered crossed alpha-cutout leaf cluster cards around each branch tip (NO smooth balls!)
  const cPos: number[] = [];
  const cUv: number[] = [];
  const cIdx: number[] = [];
  const pushCard = (cx: number, cy: number, cz: number, w: number, h: number, yaw: number, tilt: number) => {
    const base = cPos.length / 3;
    const cyaw = Math.cos(yaw);
    const syaw = Math.sin(yaw);
    const ct = Math.cos(tilt);
    const st = Math.sin(tilt);
    const corners: Array<[number, number, number, number, number]> = [
      [-w * 0.5, -h * 0.5, 0, 0, 0],
      [w * 0.5, -h * 0.5, 0, 1, 0],
      [-w * 0.5, h * 0.5, 0, 0, 1],
      [w * 0.5, h * 0.5, 0, 1, 1],
    ];
    for (const [lx, ly, lz, u, v] of corners) {
      const y1 = ly * ct - lz * st;
      const z1 = ly * st + lz * ct;
      const x2 = lx * cyaw + z1 * syaw;
      const z2 = -lx * syaw + z1 * cyaw;
      cPos.push(cx + x2, cy + y1, cz + z2);
      cUv.push(u, v);
    }
    cIdx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  };

  for (let i = 0; i < tips.length; i++) {
    const [tx, ty, tz] = tips[i];
    const cw = radius * (i === 0 ? 1.38 : 1.05 + deterministicSeed(i * 6.3) * 0.25);
    const ch = cw * 0.72;
    const yaw0 = deterministicSeed(i * 9.1) * Math.PI;
    pushCard(tx, ty, tz, cw, ch, yaw0, 0.25);
    pushCard(tx, ty + radius * 0.12, tz, cw * 0.96, ch, yaw0 + Math.PI * 0.52, -0.2);
    // Horizontal crown canopy umbrella card for overhead depth from chase cam
    pushCard(tx, ty + radius * 0.16, tz, cw * 1.12, cw * 1.04, yaw0 + 0.6, Math.PI * 0.44);
  }

  const canopyGeo = trackGeo(new THREE.BufferGeometry());
  canopyGeo.setAttribute('position', new THREE.Float32BufferAttribute(cPos, 3));
  canopyGeo.setAttribute('uv', new THREE.Float32BufferAttribute(cUv, 2));
  canopyGeo.setIndex(cIdx);
  canopyGeo.computeVertexNormals();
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
