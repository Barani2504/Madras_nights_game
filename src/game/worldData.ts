import rawMarinaMap from './data/marinaMap.json';
import {
  LoadedMarinaMap,
  loadMarinaMap,
  PalmTreeSpot,
  RoadSegment,
  validateMapJson,
  VehicleSpawnPoint,
} from './mapLoader';
import { SpatialHashGrid } from './spatialGrid';
import {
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
import {
  generateExpandedMadrasCity,
  type GeneratedCityBundle,
  type MarinaBeachVerticalSlice,
} from './world/cityGenerator';
import { buildCustomWorldCollisionRects } from './world/madrasCustomWorld';
import { migrateMarinaMapData } from './world/worldCoords';

export type { RoadSegment, VehicleSpawnPoint };

function buildExpandedMarinaMap(): {
  map: LoadedMarinaMap;
  coreRoads: RoadSegment[];
  coreBuildings: BuildingRect[];
  coreStreetLamps: StreetLamp[];
  corePalmTrees: PalmTreeSpot[];
  generated: GeneratedCityBundle;
} {
  const validatedLegacy = validateMapJson(rawMarinaMap);
  const migratedCore = migrateMarinaMapData(validatedLegacy);
  const generated = generateExpandedMadrasCity(migratedCore.roads, migratedCore.buildings);

  const allRoads = [...migratedCore.roads, ...generated.roads];
  const customBuildings = buildCustomWorldCollisionRects();
  const allBuildings = [...migratedCore.buildings, ...generated.buildings, ...customBuildings];
  const allStreetLamps = [...migratedCore.streetLamps, ...generated.streetLamps];
  const allPalmTrees = [...migratedCore.palmTrees, ...generated.palmTrees];

  const landmarksById: Record<string, LandmarkMarker> = {};
  for (const lm of migratedCore.landmarks) {
    landmarksById[lm.id] = lm;
  }

  const buildingGrid = new SpatialHashGrid<BuildingRect>(256);
  buildingGrid.insertAll(allBuildings);

  const map: LoadedMarinaMap = {
    ...migratedCore,
    roads: allRoads,
    buildings: allBuildings,
    streetLamps: allStreetLamps,
    palmTrees: allPalmTrees,
    landmarksById,
    buildingGrid,
  };

  return {
    map,
    coreRoads: migratedCore.roads,
    coreBuildings: migratedCore.buildings,
    coreStreetLamps: migratedCore.streetLamps,
    corePalmTrees: migratedCore.palmTrees,
    generated,
  };
}

const EXPANDED_WORLD_BUNDLE = buildExpandedMarinaMap();

// Validate, migrate, expand, and index the external JSON map at module load
export const MARINA_MAP: LoadedMarinaMap = EXPANDED_WORLD_BUNDLE.map;
export const CORE_ROADS: RoadSegment[] = EXPANDED_WORLD_BUNDLE.coreRoads;
export const CORE_BUILDINGS: BuildingRect[] = EXPANDED_WORLD_BUNDLE.coreBuildings;
export const CORE_STREET_LAMPS: StreetLamp[] = EXPANDED_WORLD_BUNDLE.coreStreetLamps;
export const CORE_PALM_TREES: PalmTreeSpot[] = EXPANDED_WORLD_BUNDLE.corePalmTrees;
export const PROCEDURAL_ROADS: RoadSegment[] = EXPANDED_WORLD_BUNDLE.generated.roads;
export const PROCEDURAL_BUILDINGS: BuildingRect[] = EXPANDED_WORLD_BUNDLE.generated.buildings;
export const PROCEDURAL_STREET_LAMPS: StreetLamp[] = EXPANDED_WORLD_BUNDLE.generated.streetLamps;
export const PROCEDURAL_PALM_TREES: PalmTreeSpot[] = EXPANDED_WORLD_BUNDLE.generated.palmTrees;
export const MARINA_BEACH_SLICE: MarinaBeachVerticalSlice =
  EXPANDED_WORLD_BUNDLE.generated.marinaBeachSlice;
export const PROCEDURAL_TYPOLOGY_COUNTS = EXPANDED_WORLD_BUNDLE.generated.typologyCounts;
export { loadMarinaMap };

export const WORLD_WIDTH = MARINA_MAP.width;
export const WORLD_HEIGHT = MARINA_MAP.height;
export const SEA_START_Y = MARINA_MAP.seaStartY;
export const BAY_EAST_X = MARINA_MAP.bayEastX;
export const DISTRICT_SPLIT_X = MARINA_MAP.districtSplitX;
export const DISTRICT_SPLIT_Y = MARINA_MAP.districtSplitY;

export const ROADS: RoadSegment[] = MARINA_MAP.roads;
export const BUILDINGS: BuildingRect[] = MARINA_MAP.buildings;
export const BUILDING_GRID = MARINA_MAP.buildingGrid;
export const LANDMARKS: Record<string, LandmarkMarker> = MARINA_MAP.landmarksById;
export const SHOPS: ShopEntrance[] = MARINA_MAP.shops;
export const LIGHTHOUSE_PIER = ROADS.find((r) => r.name === 'Lighthouse Pier') ?? null;
export const STUNT_RAMPS: StuntRamp[] = MARINA_MAP.stuntRamps;
export const FILM_REELS: FilmReelSpot[] = MARINA_MAP.filmReels;
export const LAUNDRY_LINES: LaundryLine[] = MARINA_MAP.laundryLines;
export const STREET_LAMPS: StreetLamp[] = MARINA_MAP.streetLamps;
export const PALM_TREES = MARINA_MAP.palmTrees;
export const INITIAL_PARKED_VEHICLES: VehicleSpawnPoint[] = MARINA_MAP.vehicleSpawns;

export const DISTRICT_LABELS: Record<DistrictId, string> = {
  harbour_row: 'Harbour Row',
  old_town: 'Old Town',
  film_street: 'Film Street',
  marina_hills: 'Marina Hills',
};

export const DISTRICT_SUBTITLES: Record<DistrictId, string> = {
  harbour_row: 'Docks, Warehouses & The Lighthouse',
  old_town: 'Narrow Lanes, Bazaars & Zafar’s Territory',
  film_street: 'Cinemas, Nightclubs & Radio Marina 98.4',
  marina_hills: 'Sea-Front Boulevards & Commissioner’s Villa',
};

export function getDistrictAt(x: number, y: number): DistrictId {
  if (x < DISTRICT_SPLIT_X && y >= DISTRICT_SPLIT_Y) return 'harbour_row';
  if (x < DISTRICT_SPLIT_X && y < DISTRICT_SPLIT_Y) return 'old_town';
  if (x >= DISTRICT_SPLIT_X && y < DISTRICT_SPLIT_Y) return 'film_street';
  return 'marina_hills';
}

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
    name: 'Marina Police Gypsy',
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
    name: 'Sundari Gold Convoy',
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
    name: 'Smuggler Twin-Outboard',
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
    id: 'film_street',
    name: 'Film Street FM',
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
