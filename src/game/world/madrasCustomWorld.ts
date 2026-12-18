import type { RoadSegment } from '../mapLoader';
import type { BuildingRect, DistrictId, MadrasBuildingTypology } from '../types';
import { COOUM_CANAL, getBaseTerrainHeight } from './terrainHeight';
import { chunkKeyAtWorldPos } from './worldCoords';

/**
 * madrasCustomWorld.ts — Deterministic Madras World Integration Layout for All Custom `.glb` Assets
 *
 * Pure TypeScript / zero Three.js dependency so cityGenerator, worldData, CollisionSystem,
 * TrainSimulation, ThreeRenderer, and Vitest unit tests share the exact same single source of truth.
 */

export interface ReservedZoneRect {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface CustomWorldPropPlacement {
  readonly id: string;
  readonly assetId: string;
  readonly label: string;
  readonly x: number;
  readonly z: number;
  readonly yOffset?: number;
  /** When set, uses exact world elevation Y (ignoring terrain depth) — ideal for river bridges & decks. */
  readonly absoluteY?: number;
  readonly rotY: number;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly scaleZ: number;
  readonly colliderW?: number;
  readonly colliderH?: number;
  readonly district: DistrictId;
  readonly wallColor?: string;
  readonly roofColor?: string;
  readonly heightOffset?: number;
  readonly nightLightHex?: number;
  readonly nightLightRadius?: number;
  readonly nightLightHeight?: number;
}

/**
 * Continuous North-South Madras Suburban Electric Railway corridor between Egmore Ave (x=8280)
 * and Triplicane Ave (x=11006). Clears every N-S arterial and crosses E-W arterials cleanly
 * at guarded level crossings!
 */
export const RAIL_CORRIDOR_X = 9140;
export const RAIL_CORRIDOR_MIN_Y = 1480;
export const RAIL_CORRIDOR_MAX_Y = 13520;
export const RAIL_TRACK_SEGMENT_LEN_WU = 400; // ~29.66m * 13.5 wu/m
export const RAIL_STATION_STOP_Y = 8420; // Adjacent to Egmore Central Train Station
export const RAIL_TRAIN_LENGTH_WU = 700; // 72m * 0.72 * 13.5
export const RAIL_TRAIN_HALF_WIDTH_WU = 24;

export const RAIL_LEVEL_CROSSING_YS: readonly number[] = [
  2480, // Perambur Barracks Rd
  4120, // Kilpauk Garden Ave
  7480, // Nungambakkam High Rd
  9446, // Anna Salai (Mount Rd)
  11240, // Royapettah High Rd
  12866, // Lloyds Rd
];

/** Functional Gas Station auto-repair bay on Anna Salai (near x=7520, y=9160). */
export const GAS_STATION_SERVICE_BAY = {
  id: 'anna_salai_gas_station',
  name: 'Anna Salai Auto Care & Petrol Bunk',
  x: 7520,
  y: 9240,
  radius: 175,
} as const;

/** Mylapore Temple Precinct centerpiece. */
export const HINDU_TEMPLE_PRECINCT = {
  id: 'kapaleeshwarar_temple',
  name: 'Sri Kapaleeshwarar Kovil Precinct',
  x: 11820,
  y: 10340,
} as const;

/** Road tunnel spanning Chintadripet Bridge Rd cleanly north of Cooum River. */
export const ROAD_TUNNEL_ZONE = {
  id: 'chintadripet_road_tunnel',
  name: 'Kilpauk Underpass Tunnel',
  centerX: 5706,
  centerY: 3300,
  halfLength: 430,
  halfClearWidth: 82,
} as const;

/** Reserved non-overlapping rects where procedural lots/alleys/palms keep clear. */
export const CUSTOM_RESERVED_ZONES: readonly ReservedZoneRect[] = [
  // Continuous Egmore double-track railway corridor (x=9066 & x=9140)
  { id: 'rail_corridor', x: RAIL_CORRIDOR_X - 155, y: 1320, w: 300, h: 12360 },
  // Citywide Madras Suburban Railway Loop corridors (West x=2300, East x=15820, North z=1720, South z=13520/15640)
  { id: 'rail_loop_west', x: 2100, y: 1560, w: 360, h: 14300 },
  { id: 'rail_loop_east', x: 15660, y: 1560, w: 380, h: 12120 },
  { id: 'rail_loop_north', x: 2160, y: 1500, w: 13800, h: 360 },
  { id: 'rail_loop_south', x: 2160, y: 13300, w: 13800, h: 360 },
  { id: 'rail_loop_guindy_south', x: 2160, y: 15460, w: 6200, h: 360 },
  // North rail marshalling yard & water tower plaza
  { id: 'rail_north_yard', x: 9280, y: 1860, w: 1580, h: 520 },
  // Egmore Central Train Station plaza
  { id: 'egmore_station_plaza', x: 8420, y: 7620, w: 620, h: 1680 },
  // Mylapore Junction Depot plaza (south of Lloyds Rd, north of South Trunk rail)
  { id: 'mylapore_station_plaza', x: 11220, y: 13040, w: 940, h: 460 },
  // Guindy Industrial Station plaza
  { id: 'guindy_station_plaza', x: 4280, y: 15040, w: 920, h: 520 },
  // Mylapore Kapaleeshwarar Hindu Temple courtyard
  { id: 'temple_precinct', x: 11460, y: 9960, w: 720, h: 760 },
  // Anna Salai Petrol Bunk, Garage & Armory
  { id: 'gas_station_precinct', x: 6180, y: 8820, w: 1840, h: 520 },
  // Kilpauk Residential & DAO Bazaar plaza
  { id: 'kilpauk_custom_block', x: 3540, y: 2640, w: 1960, h: 1340 },
  // Nungambakkam TV / Bank / City block
  { id: 'nungambakkam_custom_block', x: 3540, y: 7640, w: 1960, h: 1640 },
  // Royapettah Custom Architecture block
  { id: 'royapettah_custom_block', x: 5900, y: 9600, w: 2180, h: 1480 },
  // Harbour North Industrial Works
  { id: 'harbour_industrial_block', x: 14840, y: 9600, w: 1700, h: 1480 },
  // Harbour North Elevated Modular Flyover plaza (flat dry urban ground, clear of Cathedral Link Rd overhead)
  { id: 'harbour_overpass_zone', x: 13620, y: 7640, w: 1620, h: 1700 },
  // Chintadripet Road Tunnel clearance
  {
    id: 'road_tunnel_zone',
    x: ROAD_TUNNEL_ZONE.centerX - 170,
    y: ROAD_TUNNEL_ZONE.centerY - 470,
    w: 340,
    h: 940,
  },
];

export function overlapsReservedCustomZone(
  x: number,
  y: number,
  w: number,
  h: number,
  pad = 12
): boolean {
  for (let i = 0; i < CUSTOM_RESERVED_ZONES.length; i++) {
    const z = CUSTOM_RESERVED_ZONES[i];
    if (
      x < z.x + z.w + pad &&
      x + w + pad > z.x &&
      y < z.y + z.h + pad &&
      y + h + pad > z.y
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Complete catalog of static custom 3D buildings, landmarks, infrastructure, bridges,
 * tunnel, railway yard & street props compiled from `3d models/`.
 */
export const CUSTOM_WORLD_PLACEMENTS: readonly CustomWorldPropPlacement[] = [
  // 1. Hindu Temple Precinct (Mylapore — grounded flush on sandstone courtyard plinth)
  {
    id: 'temple_kapaleeshwarar',
    assetId: 'env_hindu_temple',
    label: 'Sri Kapaleeshwarar Kovil',
    x: HINDU_TEMPLE_PRECINCT.x,
    z: HINDU_TEMPLE_PRECINCT.y,
    yOffset: 0.2,
    rotY: 0,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    colliderW: 270,
    colliderH: 265,
    district: 'marina_hills',
    wallColor: '#d99e5b',
    roofColor: '#dfae62',
    heightOffset: 38,
    nightLightHex: 0xffb347,
    nightLightRadius: 340,
    nightLightHeight: 85,
  },

  // 2. Egmore Central Station & Railway Yard
  {
    id: 'dao_train_station',
    assetId: 'env_dao_train_station',
    label: 'Egmore Central Railway Station',
    x: 8820,
    z: RAIL_STATION_STOP_Y,
    rotY: Math.PI / 2,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    colliderW: 205,
    colliderH: 340,
    district: 'old_town',
    wallColor: '#b94436',
    roofColor: '#3a424d',
    heightOffset: 18,
    nightLightHex: 0xffe4a8,
    nightLightRadius: 320,
    nightLightHeight: 70,
  },
  {
    id: 'dao_train_station_mylapore',
    assetId: 'env_dao_train_station',
    label: 'Mylapore Junction Station House',
    x: 11680,
    z: 13270,
    rotY: 0,
    scaleX: 0.9,
    scaleY: 0.9,
    scaleZ: 0.9,
    colliderW: 290,
    colliderH: 185,
    district: 'marina_hills',
    wallColor: '#b94436',
    roofColor: '#3a424d',
    heightOffset: 16,
    nightLightHex: 0xffe4a8,
    nightLightRadius: 280,
    nightLightHeight: 65,
  },
  {
    id: 'dao_train_station_guindy',
    assetId: 'env_dao_train_station',
    label: 'Guindy Industrial Station House',
    x: 4720,
    z: 15280,
    rotY: 0,
    scaleX: 0.9,
    scaleY: 0.9,
    scaleZ: 0.9,
    colliderW: 290,
    colliderH: 185,
    district: 'harbour_row',
    wallColor: '#b94436',
    roofColor: '#3a424d',
    heightOffset: 16,
    nightLightHex: 0xffe4a8,
    nightLightRadius: 280,
    nightLightHeight: 65,
  },
  {
    id: 'train_yard_north',
    assetId: 'env_train_track_yard',
    label: 'Perambur Rail Marshalling Yard',
    x: 10040,
    z: 2080,
    rotY: 0,
    scaleX: 0.42,
    scaleY: 0.75,
    scaleZ: 0.36,
    district: 'old_town',
    nightLightHex: 0xffcc77,
    nightLightRadius: 280,
    nightLightHeight: 55,
  },
  {
    id: 'dao_water_tower_yard',
    assetId: 'env_dao_water_tower',
    label: 'Rail Yard Water Tower',
    x: 9640,
    z: 2180,
    rotY: 0,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    colliderW: 78,
    colliderH: 74,
    district: 'old_town',
    heightOffset: 32,
  },

  // 3. Anna Salai Petrol Bunk, Garage & Armory Props
  {
    id: 'dao_gas_station',
    assetId: 'env_dao_gas_station',
    label: 'Anna Salai Petrol Bunk',
    x: GAS_STATION_SERVICE_BAY.x,
    z: 9040,
    rotY: Math.PI,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    colliderW: 220,
    colliderH: 155,
    district: 'old_town',
    nightLightHex: 0xfff0c4,
    nightLightRadius: 320,
    nightLightHeight: 75,
  },
  {
    id: 'dao_garage_anna',
    assetId: 'env_dao_garage',
    label: 'Madras Motors Service Bay',
    x: 6520,
    z: 9080,
    rotY: Math.PI,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    colliderW: 190,
    colliderH: 112,
    district: 'old_town',
    nightLightHex: 0xffc878,
    nightLightRadius: 240,
    nightLightHeight: 55,
  },
  {
    id: 'dao_phonebox_station',
    assetId: 'env_dao_phonebox',
    label: 'STD Call Booth',
    x: 8960,
    z: 8660,
    rotY: Math.PI / 2,
    scaleX: 1.2,
    scaleY: 1.2,
    scaleZ: 1.2,
    district: 'old_town',
    nightLightHex: 0xff6b6b,
    nightLightRadius: 110,
    nightLightHeight: 35,
  },
  {
    id: 'dao_bountyboard_station',
    assetId: 'env_dao_bountyboard',
    label: 'Port Wanted Notice Board',
    x: 8955,
    z: 8190,
    rotY: Math.PI / 2,
    scaleX: 1.3,
    scaleY: 1.3,
    scaleZ: 1.3,
    district: 'old_town',
  },
  {
    id: 'dao_coffeeshop_station',
    assetId: 'env_dao_coffeeshop',
    label: 'Filter Kaapi Stall',
    x: 8620,
    z: 8040,
    rotY: 0,
    scaleX: 1.15,
    scaleY: 1.15,
    scaleZ: 1.15,
    colliderW: 118,
    colliderH: 78,
    district: 'old_town',
    nightLightHex: 0xffd184,
    nightLightRadius: 210,
    nightLightHeight: 45,
  },

  // 4. Kilpauk Old Residential & Boutique Plaza
  {
    id: 'old_residential_kilpauk',
    assetId: 'env_old_residential',
    label: 'Kilpauk Heritage Mansion',
    x: 3920,
    z: 3060,
    rotY: 0,
    scaleX: 1.0,
    scaleY: 1.0,
    scaleZ: 1.0,
    colliderW: 255,
    colliderH: 152,
    district: 'old_town',
    heightOffset: 22,
    nightLightHex: 0xffd699,
    nightLightRadius: 240,
    nightLightHeight: 55,
  },
  {
    id: 'bld_0_kilpauk',
    assetId: 'env_bld_0',
    label: 'Kilpauk Chambers',
    x: 4460,
    z: 3060,
    rotY: 0,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    colliderW: 305,
    colliderH: 226,
    district: 'old_town',
    heightOffset: 24,
  },
  {
    id: 'bld_1_kilpauk',
    assetId: 'env_bld_1',
    label: 'Gemini Arcade Tower',
    x: 5060,
    z: 3080,
    rotY: 0,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    colliderW: 448,
    colliderH: 256,
    district: 'old_town',
    heightOffset: 30,
  },
  {
    id: 'bld_2_kilpauk',
    assetId: 'env_bld_2',
    label: 'Kellys Flats',
    x: 4000,
    z: 3640,
    rotY: Math.PI,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    colliderW: 370,
    colliderH: 254,
    district: 'old_town',
    heightOffset: 25,
  },
  {
    id: 'dao_apothecary_kilpauk',
    assetId: 'env_dao_apothecary',
    label: 'Madras Siddha Pharmacy',
    x: 4620,
    z: 3660,
    rotY: Math.PI,
    scaleX: 1.1,
    scaleY: 1.1,
    scaleZ: 1.1,
    colliderW: 155,
    colliderH: 124,
    district: 'old_town',
  },
  {
    id: 'dao_yellowshop_kilpauk',
    assetId: 'env_dao_yellowshop',
    label: 'Saffron Silk House',
    x: 5060,
    z: 3660,
    rotY: Math.PI,
    scaleX: 1.1,
    scaleY: 1.1,
    scaleZ: 1.1,
    colliderW: 128,
    colliderH: 175,
    district: 'old_town',
  },

  // 5. Nungambakkam Commercial & Broadcast Block
  {
    id: 'bld_3_nungam',
    assetId: 'env_bld_3',
    label: 'Nungambakkam Exchange',
    x: 4120,
    z: 8140,
    rotY: 0,
    scaleX: 0.95,
    scaleY: 0.95,
    scaleZ: 0.95,
    colliderW: 510,
    colliderH: 288,
    district: 'old_town',
    heightOffset: 34,
  },
  {
    id: 'bld_4_nungam',
    assetId: 'env_bld_4',
    label: 'Sterling Commercial Plaza',
    x: 4920,
    z: 8140,
    rotY: 0,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    colliderW: 335,
    colliderH: 238,
    district: 'old_town',
    heightOffset: 24,
  },
  {
    id: 'bld_5_nungam',
    assetId: 'env_bld_5',
    label: 'College Road Annex',
    x: 3820,
    z: 8820,
    rotY: Math.PI,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    colliderW: 220,
    colliderH: 182,
    district: 'old_town',
    heightOffset: 18,
  },
  {
    id: 'dao_m3tv_nungam',
    assetId: 'env_dao_m3tv',
    label: 'Doordarshan Relay Kendra',
    x: 4320,
    z: 8840,
    rotY: Math.PI,
    scaleX: 1.05,
    scaleY: 1.05,
    scaleZ: 1.05,
    colliderW: 192,
    colliderH: 192,
    district: 'old_town',
    nightLightHex: 0x62e5ff,
    nightLightRadius: 240,
    nightLightHeight: 75,
  },
  {
    id: 'dao_bankless_nungam',
    assetId: 'env_dao_bankless',
    label: 'Madras Merchant Vault',
    x: 4780,
    z: 8840,
    rotY: Math.PI,
    scaleX: 1.05,
    scaleY: 1.05,
    scaleZ: 1.05,
    colliderW: 138,
    colliderH: 178,
    district: 'old_town',
  },
  {
    id: 'dao_shop_nungam',
    assetId: 'env_dao_shop',
    label: 'Spencers Corner Store',
    x: 5200,
    z: 8840,
    rotY: Math.PI,
    scaleX: 1.05,
    scaleY: 1.05,
    scaleZ: 1.05,
    colliderW: 145,
    colliderH: 145,
    district: 'old_town',
  },

  // 6. Royapettah Residential & Film Quarter
  {
    id: 'bld_6_royapettah',
    assetId: 'env_bld_6',
    label: 'Royapettah Clock Tower Block',
    x: 6260,
    z: 10040,
    rotY: 0,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    colliderW: 390,
    colliderH: 250,
    district: 'harbour_row',
    heightOffset: 24,
  },
  {
    id: 'bld_7_royapettah',
    assetId: 'env_bld_7',
    label: 'Woods Road Chambers',
    x: 6880,
    z: 10040,
    rotY: 0,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    colliderW: 325,
    colliderH: 212,
    district: 'harbour_row',
    heightOffset: 20,
  },
  {
    id: 'bld_8_royapettah',
    assetId: 'env_bld_8',
    label: 'Gopals Corner House',
    x: 7520,
    z: 10040,
    rotY: 0,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    colliderW: 202,
    colliderH: 182,
    district: 'harbour_row',
    heightOffset: 17,
  },
  {
    id: 'bld_9_royapettah',
    assetId: 'env_bld_9',
    label: 'Mount Road Press',
    x: 6480,
    z: 10680,
    rotY: Math.PI,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    colliderW: 440,
    colliderH: 244,
    district: 'harbour_row',
    heightOffset: 19,
  },
  {
    id: 'dao_red_royapettah',
    assetId: 'env_dao_red',
    label: 'Lal Darwaza Arcade',
    x: 7440,
    z: 10680,
    rotY: Math.PI,
    scaleX: 1.15,
    scaleY: 1.15,
    scaleZ: 1.15,
    colliderW: 158,
    colliderH: 204,
    district: 'harbour_row',
  },

  // 7. Harbour North Industrial Works & Ruins
  {
    id: 'dao_factory_harbour',
    assetId: 'env_dao_factory',
    label: 'Ennore Foundry & Mills',
    x: 15460,
    z: 10180,
    rotY: 0,
    scaleX: 1.1,
    scaleY: 1.1,
    scaleZ: 1.1,
    colliderW: 318,
    colliderH: 205,
    district: 'film_street',
    heightOffset: 22,
    nightLightHex: 0xff9e3d,
    nightLightRadius: 280,
    nightLightHeight: 65,
  },
  {
    id: 'dao_abandoned_harbour',
    assetId: 'env_dao_abandoned',
    label: 'Old Godown Ruin',
    x: 16120,
    z: 10180,
    rotY: Math.PI * 0.5,
    scaleX: 1.05,
    scaleY: 1.05,
    scaleZ: 1.05,
    colliderW: 210,
    colliderH: 220,
    district: 'film_street',
  },
  {
    id: 'dao_generator_harbour',
    assetId: 'env_dao_generator',
    label: 'MES Diesel Generator Unit',
    x: 15480,
    z: 10660,
    rotY: 0,
    scaleX: 1.35,
    scaleY: 1.35,
    scaleZ: 1.35,
    colliderW: 66,
    colliderH: 36,
    district: 'film_street',
  },

  // 8. Engineered River Arch Bridge on Harris Bridge (Egmore) & Modular Overpass Promenade
  {
    id: 'bridge_arch_egmore',
    assetId: 'env_bridge_arch',
    label: 'Harris Bridge Masonry Arch',
    x: 8280,
    z: 6260,
    absoluteY: 54.6,
    rotY: Math.PI / 2,
    scaleX: 1.24,
    scaleY: 0.72,
    scaleZ: 1.1,
    district: 'old_town',
  },
  {
    id: 'mod_bridge_ramp_n',
    assetId: 'env_mod_bridge_ramp',
    label: 'Harbour Flyover North Ramp',
    x: 13800,
    z: 7840,
    absoluteY: Math.round(getBaseTerrainHeight(13800, 8400) * 10) / 10,
    rotY: Math.PI / 2,
    scaleX: 2.0,
    scaleY: 2.0,
    scaleZ: 2.0,
    district: 'film_street',
  },
  {
    id: 'mod_bridge_straight_1',
    assetId: 'env_mod_bridge_straight',
    label: 'Harbour Flyover Main Span',
    x: 13800,
    z: 8230,
    absoluteY: Math.round(getBaseTerrainHeight(13800, 8400) * 10) / 10,
    rotY: Math.PI / 2,
    scaleX: 2.0,
    scaleY: 2.0,
    scaleZ: 2.0,
    district: 'film_street',
  },
  {
    id: 'mod_bridge_short_spur',
    assetId: 'env_mod_bridge_short',
    label: 'Harbour Flyover Deck Link',
    x: 13800,
    z: 8554,
    absoluteY: Math.round(getBaseTerrainHeight(13800, 8400) * 10) / 10,
    rotY: Math.PI / 2,
    scaleX: 2.0,
    scaleY: 2.0,
    scaleZ: 2.0,
    district: 'film_street',
  },
  {
    // Port A (IN north, local 12.21, -9.93 @ +90° Y) snaps flush to (13800.0, 8608.0);
    // sweeps 90° smoothly to Port B (OUT east) at (14393.7, 9205.8).
    id: 'mod_bridge_corner_turn',
    assetId: 'env_mod_bridge_corner',
    label: 'Harbour Flyover Curved East Turn',
    x: 14068.1,
    z: 8937.7,
    absoluteY: Math.round(getBaseTerrainHeight(13800, 8400) * 10) / 10,
    rotY: Math.PI / 2,
    scaleX: 2.0,
    scaleY: 2.0,
    scaleZ: 2.0,
    district: 'film_street',
  },
  {
    // Auxiliary curved slip-apron junction tucked cleanly inside the inner curve corner
    id: 'mod_bridge_junction',
    assetId: 'env_mod_bridge_junction',
    label: 'Harbour Flyover Slip Junction',
    x: 14258,
    z: 8790,
    absoluteY: Math.round(getBaseTerrainHeight(13800, 8400) * 10) / 10,
    rotY: Math.PI / 2,
    scaleX: 2.0,
    scaleY: 2.0,
    scaleZ: 2.0,
    district: 'film_street',
  },
  {
    // Continues straight EAST from corner Port B (14393.7, 9205.8) overhead across Cathedral Link Rd (x=14680)
    id: 'flyover_harbour_east_straight',
    assetId: 'env_mod_bridge_straight',
    label: 'Harbour Flyover Cathedral Overpass',
    x: 14663.7,
    z: 9205.8,
    absoluteY: Math.round(getBaseTerrainHeight(13800, 8400) * 10) / 10,
    rotY: 0,
    scaleX: 2.0,
    scaleY: 2.0,
    scaleZ: 2.0,
    district: 'film_street',
  },
  {
    // Descends smoothly back down to ground level at x=15173.7 (high end flush with east span)
    id: 'flyover_harbour_east_ramp',
    assetId: 'env_mod_bridge_ramp',
    label: 'Harbour Flyover East Ramp',
    x: 15053.7,
    z: 9205.8,
    absoluteY: Math.round(getBaseTerrainHeight(13800, 8400) * 10) / 10,
    rotY: 0,
    scaleX: 2.0,
    scaleY: 2.0,
    scaleZ: 2.0,
    district: 'film_street',
  },

  // 9. Kilpauk / Chintadripet Dual-Bore Road Tunnel (left/right bores centered on road lanes x=5638.5 / 5773.5)
  {
    id: 'tunnel_chintadripet',
    assetId: 'env_road_tunnel',
    label: 'Chintadripet Road Tunnel',
    x: ROAD_TUNNEL_ZONE.centerX,
    z: ROAD_TUNNEL_ZONE.centerY,
    yOffset: 0.2,
    rotY: 0,
    scaleX: 0.5,
    scaleY: 1.35,
    scaleZ: 0.55,
    district: 'old_town',
    nightLightHex: 0xffaa44,
    nightLightRadius: 290,
    nightLightHeight: 58,
  },
];

/**
 * Generates collision `BuildingRect` entries for all solid custom GLB buildings + tunnel walls
 * so Kai, vehicles, bullets, and NavGrid collide accurately against the 3D silhouettes.
 */
export function buildCustomWorldCollisionRects(): BuildingRect[] {
  const rects: BuildingRect[] = [];

  for (let i = 0; i < CUSTOM_WORLD_PLACEMENTS.length; i++) {
    const p = CUSTOM_WORLD_PLACEMENTS[i];
    if (!p.colliderW || !p.colliderH) continue;
    // Skip any coordinate in Cooum river water just to uphold map dryness invariant
    if (Math.abs(p.z - COOUM_CANAL.centerY) < COOUM_CANAL.halfWidth + 80) continue;

    rects.push({
      id: `custom_glb_${p.id}`,
      x: Math.round(p.x - p.colliderW * 0.5),
      y: Math.round(p.z - p.colliderH * 0.5),
      w: Math.round(p.colliderW),
      h: Math.round(p.colliderH),
      district: p.district,
      roofColor: p.roofColor ?? '#343c44',
      wallColor: p.wallColor ?? '#c7aa82',
      heightOffset: p.heightOffset ?? 14,
      label: p.label,
      isProcedural: true,
      chunkKey: chunkKeyAtWorldPos(p.x, p.z),
    });
  }

  // Left & right side outer portal retaining walls for dual-bore Chintadripet Tunnel (clear of broadened 188-wu road!)
  const wallH = ROAD_TUNNEL_ZONE.halfLength * 1.92;
  const wallY = ROAD_TUNNEL_ZONE.centerY - wallH * 0.5;
  rects.push(
    {
      id: 'custom_glb_tunnel_wall_w',
      x: Math.round(ROAD_TUNNEL_ZONE.centerX - 158),
      y: Math.round(wallY),
      w: 24,
      h: Math.round(wallH),
      district: 'old_town',
      roofColor: '#2c3238',
      wallColor: '#484f57',
      heightOffset: 10,
      isProcedural: true,
      chunkKey: chunkKeyAtWorldPos(ROAD_TUNNEL_ZONE.centerX, ROAD_TUNNEL_ZONE.centerY),
    },
    {
      id: 'custom_glb_tunnel_wall_e',
      x: Math.round(ROAD_TUNNEL_ZONE.centerX + 134),
      y: Math.round(wallY),
      w: 24,
      h: Math.round(wallH),
      district: 'old_town',
      roofColor: '#2c3238',
      wallColor: '#484f57',
      heightOffset: 10,
      isProcedural: true,
      chunkKey: chunkKeyAtWorldPos(ROAD_TUNNEL_ZONE.centerX, ROAD_TUNNEL_ZONE.centerY),
    }
  );

  return rects;
}

/** Exact verified GLB dimensions in world units (@ 13.5 wu/m) for all 21 building models. */
export const CUSTOM_BUILDING_NATIVE_DIMS: Readonly<
  Record<string, { w: number; d: number; minYWu: number }>
> = {
  env_hindu_temple: { w: 296, d: 291, minYWu: 0 },
  env_old_residential: { w: 263, d: 155, minYWu: 0 },
  env_bld_0: { w: 313, d: 232, minYWu: 0 },
  env_bld_1: { w: 460, d: 263, minYWu: 0 },
  env_bld_2: { w: 380, d: 262, minYWu: 0 },
  env_bld_3: { w: 551, d: 309, minYWu: 0 },
  env_bld_4: { w: 344, d: 245, minYWu: 0 },
  env_bld_5: { w: 228, d: 187, minYWu: 0 },
  env_bld_6: { w: 402, d: 258, minYWu: 0 },
  env_bld_7: { w: 336, d: 219, minYWu: 0 },
  env_bld_8: { w: 209, d: 188, minYWu: 0 },
  env_bld_9: { w: 452, d: 252, minYWu: 0 },
  env_dao_m3tv: { w: 189, d: 190, minYWu: 0 },
  env_dao_red: { w: 142, d: 182, minYWu: 0 },
  env_dao_apothecary: { w: 149, d: 119, minYWu: 0 },
  env_dao_coffeeshop: { w: 108, d: 69, minYWu: 0 },
  env_dao_abandoned: { w: 216, d: 203, minYWu: 0 },
  env_dao_shop: { w: 142, d: 143, minYWu: 0 },
  env_dao_garage: { w: 203, d: 118, minYWu: 0 },
  env_dao_yellowshop: { w: 122, d: 166, minYWu: 0 },
  env_dao_bankless: { w: 135, d: 174, minYWu: 0 },
  env_dao_factory: { w: 297, d: 191, minYWu: 0 },
};

export const ALL_CUSTOM_BUILDING_ASSET_IDS = Object.keys(
  CUSTOM_BUILDING_NATIVE_DIMS
) as readonly string[];

const TYPOLOGY_BUILDING_POOLS: Record<MadrasBuildingTypology, readonly string[]> = {
  temple_gopuram: ['env_hindu_temple'],
  warehouse: ['env_dao_factory', 'env_dao_abandoned', 'env_dao_garage'],
  tea_stall: ['env_dao_coffeeshop', 'env_dao_shop'],
  indo_saracenic: ['env_old_residential', 'env_dao_bankless', 'env_bld_1', 'env_bld_3'],
  cinema_hall: ['env_dao_m3tv', 'env_dao_red', 'env_bld_4'],
  apartment: ['env_bld_0', 'env_bld_2', 'env_bld_6', 'env_bld_7', 'env_bld_9', 'env_bld_1'],
  slum_hut: ['env_dao_abandoned', 'env_dao_coffeeshop', 'env_dao_shop'],
  shophouse: [
    'env_dao_shop',
    'env_dao_yellowshop',
    'env_dao_apothecary',
    'env_bld_5',
    'env_bld_8',
    'env_dao_red',
  ],
};

export interface CustomBuildingAssignment {
  readonly assetId: string;
  readonly cx: number;
  readonly cz: number;
  readonly yOffset: number;
  readonly rotY: number;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly scaleZ: number;
}

function hashRect(x: number, y: number, idx: number): number {
  let h = (Math.round(x) * 73856093) ^ (Math.round(y) * 19349663) ^ (idx * 83492791);
  h = ((h >>> 16) ^ h) * 0x45d9f3b;
  return (h >>> 0) & 0x7fffffff;
}

function inferBuildingTypologyAndPool(b: BuildingRect): {
  typology: MadrasBuildingTypology;
  pool: readonly string[];
} {
  if (b.typology) {
    return {
      typology: b.typology,
      pool: TYPOLOGY_BUILDING_POOLS[b.typology] ?? TYPOLOGY_BUILDING_POOLS.shophouse,
    };
  }
  const lbl = `${b.id} ${b.label ?? ''} ${b.neonSign?.text ?? ''}`.toLowerCase();
  if (lbl.includes('temple') || lbl.includes('kovil')) {
    return { typology: 'temple_gopuram', pool: ['env_hindu_temple'] };
  }
  if (lbl.includes('garage') || lbl.includes('motors')) {
    return { typology: 'warehouse', pool: ['env_dao_garage', 'env_dao_factory'] };
  }
  if (lbl.includes('cinema') || lbl.includes('regal') || lbl.includes('studio') || lbl.includes('theatre')) {
    return { typology: 'cinema_hall', pool: ['env_dao_m3tv', 'env_dao_red', 'env_bld_4'] };
  }
  if (lbl.includes('villa') || lbl.includes('court') || lbl.includes('fort') || lbl.includes('bank') || lbl.includes('prison')) {
    return { typology: 'indo_saracenic', pool: ['env_old_residential', 'env_dao_bankless', 'env_bld_1', 'env_bld_3'] };
  }
  if (lbl.includes('dock') || lbl.includes('warehouse') || lbl.includes('godown') || lbl.includes('shed')) {
    return { typology: 'warehouse', pool: ['env_dao_factory', 'env_dao_abandoned', 'env_dao_garage'] };
  }
  if (b.isTeaStall || lbl.includes('coffee') || lbl.includes('tea') || lbl.includes('chai')) {
    return { typology: 'tea_stall', pool: ['env_dao_coffeeshop', 'env_dao_shop'] };
  }
  if (b.district === 'harbour_row' && b.w * b.h > 22000) {
    return { typology: 'warehouse', pool: ['env_dao_factory', 'env_dao_abandoned', 'env_bld_7'] };
  }
  if (b.heightOffset >= 18 || b.w * b.h > 28000) {
    return { typology: 'apartment', pool: TYPOLOGY_BUILDING_POOLS.apartment };
  }
  return { typology: 'shophouse', pool: TYPOLOGY_BUILDING_POOLS.shophouse };
}

/**
 * Deterministically assigns an aspect-matched, typology-accurate 3D GLB building to ANY
 * map `BuildingRect` (both hand-authored Core City buildings and expanded procedural lots),
 * orienting the facade toward the nearest street and capping distortion so every building
 * grounds flush on terrain without stretching or overhanging sidewalks.
 */
export function resolveBuildingCustomAssignment(
  b: BuildingRect,
  roads: readonly RoadSegment[],
  index: number
): CustomBuildingAssignment {
  const { pool } = inferBuildingTypologyAndPool(b);
  const h = hashRect(b.x, b.y, index);

  const cx = b.x + b.w * 0.5;
  const cz = b.y + b.h * 0.5;

  // Determine nearest road frontage direction to orient the facade toward the street
  let bestDistSq = 420 * 420;
  let faceNorth = false;
  let faceEast = false;
  let faceWest = false;
  let foundAxis: 'h' | 'v' | null = null;

  for (let i = 0; i < roads.length; i++) {
    const r = roads[i];
    const clX = Math.max(r.x, Math.min(cx, r.x + r.w));
    const clZ = Math.max(r.y, Math.min(cz, r.y + r.h));
    const dx = clX - cx;
    const dz = clZ - cz;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      if (Math.abs(dx) > Math.abs(dz)) {
        foundAxis = 'v';
        faceEast = dx >= 0;
        faceWest = dx < 0;
      } else {
        foundAxis = 'h';
        faceNorth = dz < 0;
      }
    }
  }

  // Score candidates in the typology pool by footprint + aspect-ratio fit to minimize warping
  const lotAspect = Math.max(b.w, b.h) / Math.max(1, Math.min(b.w, b.h));
  const lotArea = b.w * b.h;
  const ranked = pool
    .map((candidateId) => {
      const d = CUSTOM_BUILDING_NATIVE_DIMS[candidateId] ?? CUSTOM_BUILDING_NATIVE_DIMS.env_dao_shop;
      const glbAspect = Math.max(d.w, d.d) / Math.max(1, Math.min(d.w, d.d));
      const aspectErr = Math.abs(Math.log(lotAspect / glbAspect));
      const areaRatio = Math.abs(Math.log(Math.max(1, lotArea) / Math.max(1, d.w * d.d)));
      return { candidateId, score: aspectErr * 2.2 + areaRatio * 0.45 };
    })
    .sort((a, c) => a.score - c.score);

  const pickBand = Math.min(ranked.length, Math.max(2, Math.ceil(ranked.length * 0.6)));
  const assetId = ranked[h % pickBand].candidateId;
  const dims = CUSTOM_BUILDING_NATIVE_DIMS[assetId] ?? CUSTOM_BUILDING_NATIVE_DIMS.env_dao_shop;

  // Align longer horizontal model dimension with longer world lot axis to avoid distortion
  const lotTallerThanWide = b.h > b.w * 1.1;
  const glbWiderThanDeep = dims.w >= dims.d;
  const rotateQuarter =
    (lotTallerThanWide && glbWiderThanDeep) ||
    (!lotTallerThanWide && !glbWiderThanDeep) ||
    (foundAxis === 'v' && Math.abs(b.w - b.h) < 35);

  let rotY = 0;
  if (rotateQuarter) {
    rotY = faceWest ? -Math.PI * 0.5 : faceEast ? Math.PI * 0.5 : h % 2 === 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
  } else {
    rotY = faceNorth ? Math.PI : 0;
  }

  const targetX = rotateQuarter ? b.h * 0.93 : b.w * 0.93;
  const targetZ = rotateQuarter ? b.w * 0.93 : b.h * 0.93;
  let scaleX = Math.max(0.28, Math.min(1.65, targetX / dims.w));
  let scaleZ = Math.max(0.28, Math.min(1.65, targetZ / dims.d));

  // Cap non-uniform horizontal stretch ratio <= 1.48x to keep doorways, roofs & windows undistorted
  const maxAspectWarp = 1.48;
  if (scaleX > scaleZ * maxAspectWarp) {
    scaleX = scaleZ * maxAspectWarp;
  } else if (scaleZ > scaleX * maxAspectWarp) {
    scaleZ = scaleX * maxAspectWarp;
  }

  const scaleY = Math.max(0.46, Math.min(1.38, (scaleX + scaleZ) * 0.5));

  return {
    assetId,
    cx,
    cz,
    yOffset: -dims.minYWu * scaleY,
    rotY,
    scaleX,
    scaleY,
    scaleZ,
  };
}
