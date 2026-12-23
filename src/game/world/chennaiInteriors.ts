import type { RegionId } from './regions';

/**
 * chennaiInteriors.ts — Stage 5 Data-Driven Interior Cell Definitions (8 Core Chennai Interiors)
 *
 * Covers: garage, tea_shop, cinema_lobby, police_station, hospital, gym, barber, clothing_store.
 * Complements the existing `Interior3DManager` in `src/game/world/interiors.ts`.
 */

export type ChennaiInteriorKind =
  | 'garage'
  | 'tea_shop'
  | 'cinema_lobby'
  | 'police_station'
  | 'hospital'
  | 'gym'
  | 'barber'
  | 'clothing_store';

export interface ChennaiInteriorCellSpec {
  readonly id: string;
  readonly kind: ChennaiInteriorKind;
  readonly nameEn: string;
  readonly nameTa: string;
  readonly regionId: RegionId;
  readonly exteriorLat: number;
  readonly exteriorLon: number;
  readonly roomSizeM: { readonly w: number; readonly d: number; readonly h: number };
  readonly spawnLocalM: { readonly x: number; readonly y: number; readonly z: number };
  readonly exitLocalM: { readonly x: number; readonly y: number; readonly z: number };
  readonly lightingHex: number;
  readonly props: readonly string[];
  readonly interactiveIds: readonly string[];
}

export const CHENNAI_INTERIOR_CELLS: readonly ChennaiInteriorCellSpec[] = [
  {
    id: 'int_garage_mylapore',
    kind: 'garage',
    nameEn: 'Mylapore Auto Workshop',
    nameTa: 'மயிலாப்பூர் ஆட்டோ பணிமனை',
    regionId: 'marina_mylapore',
    exteriorLat: 13.0329,
    exteriorLon: 80.2684,
    roomSizeM: { w: 14, d: 18, h: 5.5 },
    spawnLocalM: { x: 0, y: 0, z: 6.5 },
    exitLocalM: { x: 0, y: 0, z: 8.5 },
    lightingHex: 0xffd28a,
    props: ['hydraulic_lift', 'tool_rack', 'oil_drums', 'spare_tyres', 'rolling_shutter'],
    interactiveIds: ['repair_vehicle', 'spray_paint', 'store_vehicle'],
  },
  {
    id: 'int_tea_shop_marina',
    kind: 'tea_shop',
    nameEn: 'Triplicane Filter Coffee & Tea Stall',
    nameTa: 'திருவல்லிக்கேணி தேநீர் கடை',
    regionId: 'marina_mylapore',
    exteriorLat: 13.0582,
    exteriorLon: 80.2748,
    roomSizeM: { w: 7, d: 9, h: 3.4 },
    spawnLocalM: { x: 0, y: 0, z: 2.8 },
    exitLocalM: { x: 0, y: 0, z: 4.1 },
    lightingHex: 0xffc670,
    props: ['brass_samovar', 'wooden_benches', 'glass_jar_snacks', 'ceiling_fan'],
    interactiveIds: ['buy_filter_coffee', 'buy_idli_sambar', 'hear_rumour'],
  },
  {
    id: 'int_cinema_mount_road',
    kind: 'cinema_lobby',
    nameEn: 'Devi Arcade Cinema Lobby',
    nameTa: 'தேவி சினிமா அரங்கம்',
    regionId: 'central_commerce',
    exteriorLat: 13.0604,
    exteriorLon: 80.2611,
    roomSizeM: { w: 16, d: 20, h: 6.8 },
    spawnLocalM: { x: 0, y: 0, z: 7.5 },
    exitLocalM: { x: 0, y: 0, z: 9.2 },
    lightingHex: 0xff4e93,
    props: ['ticket_counter', 'painted_film_posters', 'snack_kiosk', 'red_carpet_ropes'],
    interactiveIds: ['watch_reel_cutscene', 'buy_street_bajji'],
  },
  {
    id: 'int_police_egmore',
    kind: 'police_station',
    nameEn: 'Egmore Division Police Station',
    nameTa: 'எழும்பூர் காவல் நிலையம்',
    regionId: 'egmore_transit',
    exteriorLat: 13.0772,
    exteriorLon: 80.2602,
    roomSizeM: { w: 14, d: 16, h: 4.2 },
    spawnLocalM: { x: 0, y: 0, z: 6.0 },
    exitLocalM: { x: 0, y: 0, z: 7.6 },
    lightingHex: 0xbfd7ff,
    props: ['duty_desk', 'case_files_rack', 'holding_cell', 'ceiling_fan', 'wanted_board'],
    interactiveIds: ['pay_bribe', 'start_vigilante'],
  },
  {
    id: 'int_hospital_gh',
    kind: 'hospital',
    nameEn: 'Madras General Hospital Ward',
    nameTa: 'சென்னை பொது மருத்துவமனை',
    regionId: 'egmore_transit',
    exteriorLat: 13.0812,
    exteriorLon: 80.2768,
    roomSizeM: { w: 18, d: 22, h: 4.6 },
    spawnLocalM: { x: 0, y: 0, z: 8.5 },
    exitLocalM: { x: 0, y: 0, z: 10.4 },
    lightingHex: 0xe6f7ff,
    props: ['reception_counter', 'stretcher_beds', 'medicine_cabinet', 'privacy_screens'],
    interactiveIds: ['heal_full', 'start_ambulance'],
  },
  {
    id: 'int_gym_mylapore',
    kind: 'gym',
    nameEn: 'Coastal Iron Classic Gym',
    nameTa: 'கடற்கரை உடற்பயிற்சி கூடம்',
    regionId: 'marina_mylapore',
    exteriorLat: 13.0352,
    exteriorLon: 80.2722,
    roomSizeM: { w: 12, d: 16, h: 4.5 },
    spawnLocalM: { x: 0, y: 0, z: 6.0 },
    exitLocalM: { x: 0, y: 0, z: 7.6 },
    lightingHex: 0xffe2a8,
    props: ['barbell_rack', 'punching_bag', 'treadmill_belt', 'wall_mirror'],
    interactiveIds: ['train_treadmill', 'train_weights', 'train_boxing'],
  },
  {
    id: 'int_barber_mylapore',
    kind: 'barber',
    nameEn: 'Mylapore Classic Barber',
    nameTa: 'மயிலாப்பூர் சலூன்',
    regionId: 'marina_mylapore',
    exteriorLat: 13.0342,
    exteriorLon: 80.2706,
    roomSizeM: { w: 7, d: 8, h: 3.4 },
    spawnLocalM: { x: 0, y: 0, z: 2.4 },
    exitLocalM: { x: 0, y: 0, z: 3.6 },
    lightingHex: 0xfff0d4,
    props: ['revolving_barber_chair', 'wall_mirror', 'comb_tray', 'vintage_radio'],
    interactiveIds: ['change_hairstyle'],
  },
  {
    id: 'int_clothing_tnagar',
    kind: 'clothing_store',
    nameEn: 'Pondy Bazaar Silk & Cotton House',
    nameTa: 'பாண்டி பஜார் ஜவுளி மாளிகை',
    regionId: 'central_commerce',
    exteriorLat: 13.0419,
    exteriorLon: 80.2376,
    roomSizeM: { w: 11, d: 14, h: 4.0 },
    spawnLocalM: { x: 0, y: 0, z: 5.0 },
    exitLocalM: { x: 0, y: 0, z: 6.6 },
    lightingHex: 0xffdf9e,
    props: ['garment_racks', 'changing_booth', 'fabric_counter', 'mirror_corner'],
    interactiveIds: ['equip_outfit', 'buy_outfit'],
  },
];

export function getChennaiInteriorByKind(kind: ChennaiInteriorKind): ChennaiInteriorCellSpec {
  return CHENNAI_INTERIOR_CELLS.find((c) => c.kind === kind)!;
}
