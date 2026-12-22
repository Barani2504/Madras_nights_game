import { SpatialHashGrid } from './spatialGrid';
import type {
  BuildingRect,
  DistrictId,
  FilmReelSpot,
  LandmarkMarker,
  LaundryLine,
  RadioStation,
  ShopEntrance,
  StreetLamp,
  StuntRamp,
  VehicleKind,
  VehicleSpec,
  WeaponDef,
  WeaponId,
} from './types';
import { chennaiLatLonToMacroWorld } from './world/worldCoords';

export interface RoadSegment {
  x: number;
  y: number;
  w: number;
  h: number;
  orientation: 'h' | 'v';
  name: string;
  roadClass?: 'arterial' | 'collector' | 'alley' | 'flyover' | 'bridge';
  isProcedural?: boolean;
  chunkKey?: string;
}

export interface VehicleSpawnPoint {
  kind: VehicleKind;
  x: number;
  y: number;
  angle: number;
}

export interface ChennaiDistrictSpec {
  readonly id: DistrictId;
  readonly name: string;
  readonly tamil: string;
  readonly lat: number;
  readonly lon: number;
  readonly x: number;
  readonly z: number;
  readonly character: string;
  readonly color: string;
}

function makeDistrict(
  id: DistrictId,
  name: string,
  tamil: string,
  lat: number,
  lon: number,
  character: string,
  color: string
): ChennaiDistrictSpec {
  const pt = chennaiLatLonToMacroWorld(lat, lon);
  return { id, name, tamil, lat, lon, x: pt.x, z: pt.z, character, color };
}

/** 15 real Greater Chennai Corporation districts anchored to verified WGS-84 coordinates. */
export const CHENNAI_DISTRICTS: readonly ChennaiDistrictSpec[] = [
  makeDistrict('george_town', 'George Town', 'ஜார்ஜ் டவுன்', 13.0955, 80.2835, 'Historic wholesale bazaars, Parry’s Corner & narrow lanes', '#f59e0b'),
  makeDistrict('egmore', 'Egmore', 'எழும்பூர்', 13.0794, 80.2567, 'Colonial heritage rail hub, museum & Indo-Saracenic avenues', '#06b6d4'),
  makeDistrict('nungambakkam', 'Nungambakkam', 'நுங்கம்பாக்கம்', 13.0600, 80.2450, 'High-street boulevards, consulates & midnight cafes', '#a855f7'),
  makeDistrict('mylapore', 'Mylapore', 'மயிலாப்பூர்', 13.0338, 80.2699, 'Kapaleeshwarar temple tanks, agraharams & classical heritage', '#eab308'),
  makeDistrict('santhome', 'Santhome', 'சாந்தோம்', 13.0324, 80.2786, 'Basilica coastline, fishing hamlets & breezy shore road', '#38bdf8'),
  makeDistrict('marina', 'Marina & Chepauk', 'மரினா', 13.0500, 80.2824, 'Bay of Bengal promenade, Chepauk stadium & lighthouse', '#00e5ff'),
  makeDistrict('t_nagar', 'T. Nagar', 'தி. நகர்', 13.0418, 80.2341, 'Pondy Bazaar silks, cinema marquees & crowded shopping spine', '#ec4899'),
  makeDistrict('teynampet', 'Teynampet', 'தேனாம்பேட்டை', 13.0450, 80.2500, 'Anna Salai flyovers, Gemini Circle & commercial towers', '#fb7185'),
  makeDistrict('anna_nagar', 'Anna Nagar', 'அண்ணா நகர்', 13.0850, 80.2101, 'Planned orthogonal avenues, Tower Park & broad boulevards', '#10b981'),
  makeDistrict('adyar', 'Adyar', 'அடையாறு', 13.0000, 80.2667, 'Adyar estuary, banyan canopy & riverside residential drives', '#22c55e'),
  makeDistrict('guindy', 'Guindy', 'கிண்டி', 13.0067, 80.2206, 'Industrial estate, Kathipara interchange & Race Course', '#f97316'),
  makeDistrict('velachery', 'Velachery', 'வேளச்சேரி', 12.9815, 80.2180, 'MRTS southern terminal, marshland edge & tech transit hub', '#14b8a6'),
  makeDistrict('omr', 'OMR Corridor', 'ஓஎம்ஆர்', 12.9480, 80.2440, 'IT expressway, glass parks & Buckingham Canal edge', '#6366f1'),
  makeDistrict('royapuram', 'Royapuram', 'ராயபுரம்', 13.1050, 80.2900, 'Northern rail terminus, fishing harbour & coastal docklands', '#0ea5e9'),
  makeDistrict('harbour', 'Harbour & Fort', 'துறைமுகம்', 13.0796, 80.2875, 'Chennai Port breakwaters, Fort St. George & cargo berths', '#64748b'),
] as const;

/** Returns the nearest real Chennai district for any macro world coordinate `(x, z)`. */
export function districtForPoint(x: number, z: number): ChennaiDistrictSpec {
  let best = CHENNAI_DISTRICTS[0];
  let bestDistSq = Infinity;
  for (let i = 0; i < CHENNAI_DISTRICTS.length; i++) {
    const d = CHENNAI_DISTRICTS[i];
    const dx = x - d.x;
    const dz = z - d.z;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = d;
    }
  }
  return best;
}

export const DISTRICT_LABELS: Record<DistrictId, string> = CHENNAI_DISTRICTS.reduce(
  (acc, d) => {
    acc[d.id] = d.name;
    return acc;
  },
  {} as Record<DistrictId, string>
);

export const DISTRICT_SUBTITLES: Record<DistrictId, string> = CHENNAI_DISTRICTS.reduce(
  (acc, d) => {
    acc[d.id] = d.character;
    return acc;
  },
  {} as Record<DistrictId, string>
);

export function getDistrictAt(x: number, z: number): DistrictId {
  return districtForPoint(x, z).id;
}

/** Real Greater Chennai macro world envelope (`21.6 km × 42.7 km @ 1.35 wu/m`). */
export const WORLD_WIDTH = 30_000;
export const WORLD_HEIGHT = 58_000;
export const SEA_START_Y = 28_000;
export const BAY_EAST_X = 14_000;
export const LIGHTHOUSE_PIER: RoadSegment | null = null;

/** Indexed live from `chennaiWorld.buildings` on boot. */
export const BUILDING_GRID = new SpatialHashGrid<BuildingRect>(256);

function lm(id: string, name: string, lat: number, lon: number): LandmarkMarker {
  const pt = chennaiLatLonToMacroWorld(lat, lon);
  return { id, name, district: districtForPoint(pt.x, pt.z).id, x: pt.x, y: pt.z };
}

/** Mission & service landmark anchors mapped strictly to real Chennai lat/lon coordinates. */
export const LANDMARKS: Record<string, LandmarkMarker> = {
  chennai_central: lm('chennai_central', 'Chennai Central Station', 13.0830, 80.2754),
  gemini_flyover: lm('gemini_flyover', 'Gemini Flyover', 13.0520, 80.2555),
  prison_gate: lm('prison_gate', 'Chennai Central Station', 13.0830, 80.2754),
  gears_garage: lm('gears_garage', 'Gemini Flyover Garage', 13.0520, 80.2555),
  radio_marina: lm('radio_marina', 'AIR Santhome Studio', 13.0324, 80.2786),
  rathnavel_office: lm('rathnavel_office', 'Chennai Port HQ', 13.0796, 80.2875),
  sundari_dock: lm('sundari_dock', 'Chennai Port Docks', 13.0825, 80.2920),
  sundari_pier_water: lm('sundari_pier_water', 'Harbour Breakwater', 13.0850, 80.3010),
  bay_buoy_1: lm('bay_buoy_1', 'Bay of Bengal Buoy', 13.0540, 80.3040),
  smuggle_3: lm('smuggle_3', 'Kasimedu Fishing Berth', 13.1160, 80.2980),
  shop_1: lm('shop_1', 'Parry’s Corner Market', 13.0885, 80.2856),
  shop_2: lm('shop_2', 'Pondy Bazaar Arcade', 13.0418, 80.2341),
  shop_3: lm('shop_3', 'Mylapore Tank Stalls', 13.0338, 80.2699),
  fish_market: lm('fish_market', 'Nochikuppam Fish Market', 13.0372, 80.2804),
  regal_cinema: lm('regal_cinema', 'Anna Salai Theatre', 13.0650, 80.2640),
  rival_garage: lm('rival_garage', 'Royapuram Yard', 13.1050, 80.2900),
  neon_lotus: lm('neon_lotus', 'T. Nagar Club Strip', 13.0418, 80.2341),
  film_rooftops: lm('film_rooftops', 'Kodambakkam & T. Nagar Rooftops', 13.0480, 80.2280),
  seafront_start: lm('seafront_start', 'Marina Beach Promenade', 13.0499526, 80.2824026),
  race_cp1: lm('race_cp1', 'Santhome Beachfront', 13.0324, 80.2786),
  zafar_warehouse: lm('zafar_warehouse', 'George Town Godown', 13.0955, 80.2835),
  highway_convoy: lm('highway_convoy', 'Guindy Kathipara Loop', 13.0067, 80.2206),
  lighthouse: lm('lighthouse', 'Marina Lighthouse', 13.0398, 80.2794),
  press_1: lm('press_1', 'Mount Road Press', 13.0580, 80.2580),
  george_town_bazaar: lm('george_town_bazaar', 'George Town Bazaar', 13.0955, 80.2835),
  police_depot: lm('police_depot', 'Egmore Police Commissioner', 13.0736, 80.2608),
  marina_hospital: lm('marina_hospital', 'Rajiv Gandhi Govt Hospital', 13.0819, 80.2768),
  commissioner_villa: lm('commissioner_villa', 'Adyar Estuary Villa', 13.0000, 80.2667),
  egmore_station: lm('egmore_station', 'Chennai Egmore Station', 13.079444, 80.256667),
  kapaleeshwarar: lm('kapaleeshwarar', 'Kapaleeshwarar Temple', 13.03376, 80.2699156),
  omr_hub: lm('omr_hub', 'OMR IT Corridor', 12.9480, 80.2440),
  velachery_hub: lm('velachery_hub', 'Velachery MRTS', 12.9815, 80.2180),
  anna_nagar_tower: lm('anna_nagar_tower', 'Anna Nagar Tower Park', 13.0850, 80.2101),
};

function shop(
  id: string,
  name: string,
  subtitle: string,
  kind: ShopEntrance['kind'],
  lat: number,
  lon: number,
  color: string,
  accent: string,
  radius = 48
): ShopEntrance {
  const pt = chennaiLatLonToMacroWorld(lat, lon);
  return {
    id,
    name,
    subtitle,
    kind,
    district: districtForPoint(pt.x, pt.z).id,
    x: pt.x,
    y: pt.z,
    color,
    accent,
    radius,
  };
}

export const GAS_STATION_SERVICE_BAY = {
  id: 'anna_salai_service',
  name: 'Anna Salai Fuel & Service',
  x: LANDMARKS.gemini_flyover.x,
  y: LANDMARKS.gemini_flyover.y,
  radius: 80,
} as const;

export const SHOPS: ShopEntrance[] = [
  shop('shop_georgetown_arms', 'George Town Arms Supply', 'Hardware & Ammo', 'weapon', 13.0906, 80.2856, '#ff2e88', '#ffd166'),
  shop('shop_tnagar_garage', 'T. Nagar Pay-n-Spray', 'Repair & Respray', 'garage', 13.0418, 80.2341, '#00e5ff', '#38bdf8'),
  shop('shop_mylapore_cloth', 'Mylapore Silk Tailor', 'Outfits & Disguises', 'clothing', 13.0338, 80.2699, '#eab308', '#fde047'),
  shop('shop_marina_safehouse', 'Marina Promenade Safehouse', 'Rest, Save & Heal', 'safehouse', 13.0500, 80.2824, '#10b981', '#34d399'),
  shop('shop_omr_garage', 'OMR Corridor Garage', 'Repair & Respray', 'garage', 12.9788, 80.2508, '#6366f1', '#818cf8'),
];

export const STUNT_RAMPS: StuntRamp[] = Array.from({ length: 25 }, (_, i) => {
  const d = CHENNAI_DISTRICTS[i % CHENNAI_DISTRICTS.length];
  const ring = Math.floor(i / CHENNAI_DISTRICTS.length);
  const angle = (i * 1.15) % (Math.PI * 2);
  const off = 140 + ring * 180;
  return {
    id: `ramp_chennai_${i + 1}`,
    x: d.x + Math.cos(angle) * off,
    y: d.z + Math.sin(angle) * off,
    angle,
    length: 80 + (i % 4) * 6,
    width: 40,
    name: `${d.name} Jump #${ring + 1}`,
  };
});

export const FILM_REELS: FilmReelSpot[] = Array.from({ length: 50 }, (_, i) => {
  const d = CHENNAI_DISTRICTS[i % CHENNAI_DISTRICTS.length];
  const ring = Math.floor(i / CHENNAI_DISTRICTS.length);
  const a = i * 2.3999632; // deterministic golden-angle scatter around each district centre
  const r = 90 + ring * 165;
  return {
    id: `reel_${i + 1}`,
    x: d.x + Math.cos(a) * r,
    y: d.z + Math.sin(a) * r,
    district: d.id,
  };
});

export const LAUNDRY_LINES: LaundryLine[] = [];
export const STREET_LAMPS: StreetLamp[] = [];
export const INITIAL_PARKED_VEHICLES: VehicleSpawnPoint[] = [
  { kind: 'rusty_sedan', x: LANDMARKS.seafront_start.x - 14, y: LANDMARKS.seafront_start.y + 8, angle: Math.PI / 2 },
  { kind: 'taxi', x: LANDMARKS.chennai_central.x + 18, y: LANDMARKS.chennai_central.y + 12, angle: 0 },
  { kind: 'auto_rickshaw', x: LANDMARKS.egmore_station.x - 16, y: LANDMARKS.egmore_station.y + 14, angle: Math.PI / 2 },
];

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  fists: {
    id: 'fists',
    name: 'Fists',
    damage: 18,
    range: 42,
    cooldown: 0.34,
    spread: 0,
    isMelee: true,
    ammoPerClip: 0,
    color: '#ffd166',
  },
  pipe: {
    id: 'pipe',
    name: 'Iron Pipe',
    damage: 34,
    range: 56,
    cooldown: 0.44,
    spread: 0,
    isMelee: true,
    ammoPerClip: 0,
    color: '#ff9e3d',
  },
  pistol: {
    id: 'pistol',
    name: '9mm Service Pistol',
    damage: 32,
    range: 420,
    cooldown: 0.28,
    spread: 0.05,
    isMelee: false,
    ammoPerClip: 12,
    color: '#00e5ff',
  },
  smg: {
    id: 'smg',
    name: 'Port SMG',
    damage: 21,
    range: 380,
    cooldown: 0.11,
    spread: 0.12,
    isMelee: false,
    ammoPerClip: 30,
    color: '#ff2e88',
  },
  shotgun: {
    id: 'shotgun',
    name: 'Harbour Pump Shotgun',
    damage: 16,
    range: 270,
    cooldown: 0.68,
    spread: 0.34,
    pellets: 6,
    isMelee: false,
    ammoPerClip: 6,
    color: '#ff9e3d',
  },
  molotov: {
    id: 'molotov',
    name: 'Monsoon Molotov',
    damage: 28,
    range: 320,
    cooldown: 0.95,
    spread: 0.04,
    isMelee: false,
    isThrown: true,
    ammoPerClip: 4,
    color: '#ff6b35',
  },
  grenade: {
    id: 'grenade',
    name: 'Port Frag Grenade',
    damage: 95,
    range: 340,
    cooldown: 1.15,
    spread: 0.04,
    isMelee: false,
    isThrown: true,
    ammoPerClip: 4,
    color: '#10b981',
  },
};

export const VEHICLE_SPECS: Record<VehicleKind, VehicleSpec> = {
  rusty_sedan: {
    kind: 'rusty_sedan',
    name: "Gears' Rusty Sedan",
    width: 30,
    length: 58,
    maxSpeed: 360,
    accel: 340,
    turnRate: 3.1,
    grip: 6.2,
    driftGrip: 2.1,
    maxHp: 130,
    primaryColor: '#4c707d',
    accentColor: '#d48c46',
  },
  auto_rickshaw: {
    kind: 'auto_rickshaw',
    name: 'Auto-Rickshaw',
    width: 24,
    length: 42,
    maxSpeed: 295,
    accel: 390,
    turnRate: 4.1,
    grip: 7.4,
    driftGrip: 2.8,
    maxHp: 85,
    primaryColor: '#1a2029',
    accentColor: '#f7c924',
  },
  taxi: {
    kind: 'taxi',
    name: 'Midnight Ambassador Taxi',
    width: 32,
    length: 60,
    maxSpeed: 375,
    accel: 350,
    turnRate: 3.0,
    grip: 6.5,
    driftGrip: 2.2,
    maxHp: 145,
    primaryColor: '#19212a',
    accentColor: '#ffbf2e',
  },
  sports_coupe: {
    kind: 'sports_coupe',
    name: 'Marina GT Turbo',
    width: 30,
    length: 62,
    maxSpeed: 485,
    accel: 490,
    turnRate: 3.3,
    grip: 6.8,
    driftGrip: 2.0,
    maxHp: 135,
    primaryColor: '#ff2e88',
    accentColor: '#00e5ff',
  },
  police_cruiser: {
    kind: 'police_cruiser',
    name: 'Chennai Police Gypsy',
    width: 31,
    length: 60,
    maxSpeed: 420,
    accel: 410,
    turnRate: 3.3,
    grip: 6.8,
    driftGrip: 2.3,
    maxHp: 160,
    primaryColor: '#eef3f7',
    accentColor: '#1d4d8f',
    hasSiren: true,
  },
  armoured_van: {
    kind: 'armoured_van',
    name: 'Armoured War Rig',
    width: 38,
    length: 74,
    maxSpeed: 365,
    accel: 310,
    turnRate: 2.4,
    grip: 7.0,
    driftGrip: 2.8,
    maxHp: 340,
    primaryColor: '#2c3d4f',
    accentColor: '#ff9e3d',
  },
  scooter: {
    kind: 'scooter',
    name: 'Tiffin Scooter',
    width: 16,
    length: 34,
    maxSpeed: 335,
    accel: 450,
    turnRate: 4.4,
    grip: 8.2,
    driftGrip: 3.2,
    maxHp: 65,
    primaryColor: '#00c4d4',
    accentColor: '#ffe082',
  },
  gold_truck: {
    kind: 'gold_truck',
    name: 'Port Gold Convoy',
    width: 40,
    length: 84,
    maxSpeed: 315,
    accel: 245,
    turnRate: 2.1,
    grip: 6.8,
    driftGrip: 3.0,
    maxHp: 280,
    primaryColor: '#3d3024',
    accentColor: '#ffd166',
  },
  speedboat: {
    kind: 'speedboat',
    name: 'Bay Twin-Outboard',
    width: 28,
    length: 66,
    maxSpeed: 455,
    accel: 375,
    turnRate: 2.9,
    grip: 2.4,
    driftGrip: 1.35,
    maxHp: 175,
    primaryColor: '#e6f1f5',
    accentColor: '#00e5ff',
    isBoat: true,
  },
};

export const RADIO_STATIONS: RadioStation[] = [
  {
    id: 'radio_marina',
    name: 'Radio Marina 98.4',
    freq: '98.4 FM',
    host: 'Meena Devaraj · Voice of the Sea',
    genre: 'Monsoon Synth & Coastal Melodies',
    accent: '#00e5ff',
  },
  {
    id: 'anna_salai_fm',
    name: 'Anna Salai FM',
    freq: '101.2 FM',
    host: 'DJ Vikram · Midnight Marquee',
    genre: 'Retro Cinema & Indie Disco',
    accent: '#ff2e88',
  },
  {
    id: 'harbour_bass',
    name: 'Harbour Bass',
    freq: '93.6 FM',
    host: 'Late Shift Automatic',
    genre: 'Noir Port Grooves',
    accent: '#ff9e3d',
  },
  {
    id: 'off',
    name: 'Radio Off',
    freq: '---',
    host: 'Monsoon Rain Only',
    genre: 'Ambient City',
    accent: '#8aa4b5',
  },
];
