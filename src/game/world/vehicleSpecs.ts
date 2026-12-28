/**
 * src/game/world/vehicleSpecs.ts — Canonical Phase 5 Vehicle Data Specs (16 Types)
 *
 * Single source of truth for dimensions, wheelbase, wheel radius, mass, power, speed,
 * braking, turning circle, seats, door positions, and sound profile across all land,
 * rail, and air vehicles. Traffic drives on the LEFT (`driveSide: 'LHT'`).
 *
 * Verified anchor: Porsche 992 Carrera = 4.519 × 1.852 × 1.298 m (manufacturer spec).
 * Entries not backed by an official datasheet are explicitly marked `ESTIMATE`.
 */

export type VehicleTypeId =
  | 'mtc_bus'
  | 'auto_rickshaw'
  | 'hatchback'
  | 'sedan'
  | 'suv'
  | 'scooter'
  | 'motorcycle'
  | 'police_harley'
  | 'porsche_992'
  | 'alfa_stradale'
  | 'van'
  | 'lorry'
  | 'emu'
  | 'metro_train'
  | 'helicopter'
  | 'aeroplane';

export type VehicleCategory = 'car' | 'two_wheeler' | 'three_wheeler' | 'heavy' | 'rail' | 'air';

export interface LocalVec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface VehicleDataSpec {
  readonly id: VehicleTypeId;
  readonly displayName: string;
  readonly category: VehicleCategory;
  readonly glbAssetId: string | null;
  readonly lengthM: number;
  readonly widthM: number;
  readonly heightM: number;
  readonly wheelbaseM: number;
  readonly wheelRadiusM: number;
  readonly massKg: number;
  readonly powerKw: number;
  readonly topSpeedKmh: number;
  readonly accelMps2: number;
  readonly brakeMps2: number;
  readonly turningCircleM: number;
  readonly seats: number;
  readonly doorPositionsLocal: readonly LocalVec3[]; // meters relative to center (+X right, +Z forward)
  readonly soundProfile: string;
  readonly canLean: boolean;
  readonly hasRotorOrProp: boolean;
  readonly driveSide: 'LHT';
  readonly source: string;
}

export const VEHICLE_SPECS: Readonly<Record<VehicleTypeId, VehicleDataSpec>> = {
  mtc_bus: {
    id: 'mtc_bus',
    displayName: 'MTC City Bus',
    category: 'heavy',
    glbAssetId: 'veh_city_bus',
    lengthM: 11.2,
    widthM: 2.55,
    heightM: 3.15,
    wheelbaseM: 5.5,
    wheelRadiusM: 0.51,
    massKg: 11500,
    powerKw: 135,
    topSpeedKmh: 75,
    accelMps2: 1.4,
    brakeMps2: 5.0,
    turningCircleM: 21.0,
    seats: 42,
    doorPositionsLocal: [
      { x: -1.28, y: 0.4, z: 4.1 },
      { x: -1.28, y: 0.4, z: -2.8 },
    ],
    soundProfile: 'diesel_bus_inline6',
    canLean: false,
    hasRotorOrProp: false,
    driveSide: 'LHT',
    source: 'ESTIMATE: typical Indian 11 m single-deck urban transit bus',
  },
  auto_rickshaw: {
    id: 'auto_rickshaw',
    displayName: 'Chennai Auto-Rickshaw',
    category: 'three_wheeler',
    glbAssetId: 'veh_tuktuk',
    lengthM: 2.63,
    widthM: 1.3,
    heightM: 1.72,
    wheelbaseM: 2.0,
    wheelRadiusM: 0.22,
    massKg: 350,
    powerKw: 7.5,
    topSpeedKmh: 65,
    accelMps2: 2.1,
    brakeMps2: 5.5,
    turningCircleM: 5.8,
    seats: 4,
    doorPositionsLocal: [
      { x: -0.65, y: 0.35, z: -0.2 },
      { x: 0.65, y: 0.35, z: -0.2 },
    ],
    soundProfile: 'two_stroke_auto',
    canLean: false,
    hasRotorOrProp: false,
    driveSide: 'LHT',
    source: 'ESTIMATE: typical 3-wheeler Bajaj RE-class city auto',
  },
  hatchback: {
    id: 'hatchback',
    displayName: 'Compact Hatchback',
    category: 'car',
    glbAssetId: 'veh_city_car_1',
    lengthM: 3.85,
    widthM: 1.68,
    heightM: 1.48,
    wheelbaseM: 2.45,
    wheelRadiusM: 0.29,
    massKg: 980,
    powerKw: 60,
    topSpeedKmh: 145,
    accelMps2: 3.2,
    brakeMps2: 7.8,
    turningCircleM: 9.8,
    seats: 5,
    doorPositionsLocal: [
      { x: -0.84, y: 0.45, z: 0.3 },
      { x: 0.84, y: 0.45, z: 0.3 },
    ],
    soundProfile: 'inline4_compact',
    canLean: false,
    hasRotorOrProp: false,
    driveSide: 'LHT',
    source: 'ESTIMATE: typical Indian B-segment hatchback',
  },
  sedan: {
    id: 'sedan',
    displayName: 'Classic Madras Sedan',
    category: 'car',
    glbAssetId: 'veh_rusty_sedan',
    lengthM: 4.35,
    widthM: 1.72,
    heightM: 1.46,
    wheelbaseM: 2.6,
    wheelRadiusM: 0.31,
    massKg: 1180,
    powerKw: 75,
    topSpeedKmh: 155,
    accelMps2: 3.4,
    brakeMps2: 8.0,
    turningCircleM: 10.6,
    seats: 5,
    doorPositionsLocal: [
      { x: -0.86, y: 0.45, z: 0.4 },
      { x: 0.86, y: 0.45, z: 0.4 },
    ],
    soundProfile: 'inline4_sedan',
    canLean: false,
    hasRotorOrProp: false,
    driveSide: 'LHT',
    source: 'ESTIMATE: Hindustan Ambassador / classic Indian sedan envelope',
  },
  suv: {
    id: 'suv',
    displayName: 'Utility SUV',
    category: 'car',
    glbAssetId: 'veh_city_car_2',
    lengthM: 4.49,
    widthM: 1.88,
    heightM: 1.82,
    wheelbaseM: 2.75,
    wheelRadiusM: 0.38,
    massKg: 1850,
    powerKw: 110,
    topSpeedKmh: 165,
    accelMps2: 3.0,
    brakeMps2: 7.4,
    turningCircleM: 11.4,
    seats: 7,
    doorPositionsLocal: [
      { x: -0.94, y: 0.65, z: 0.45 },
      { x: 0.94, y: 0.65, z: 0.45 },
    ],
    soundProfile: 'turbodiesel_suv',
    canLean: false,
    hasRotorOrProp: false,
    driveSide: 'LHT',
    source: 'ESTIMATE: typical Indian mid-size SUV',
  },
  scooter: {
    id: 'scooter',
    displayName: 'City Scooter (NMax)',
    category: 'two_wheeler',
    glbAssetId: 'veh_nmax_scooter',
    lengthM: 1.94,
    widthM: 0.74,
    heightM: 1.16,
    wheelbaseM: 1.34,
    wheelRadiusM: 0.23,
    massKg: 131,
    powerKw: 11.3,
    topSpeedKmh: 105,
    accelMps2: 3.6,
    brakeMps2: 7.2,
    turningCircleM: 4.2,
    seats: 2,
    doorPositionsLocal: [
      { x: -0.38, y: 0.76, z: -0.1 },
      { x: 0.38, y: 0.76, z: -0.1 },
    ],
    soundProfile: 'single_cvt_scooter',
    canLean: true,
    hasRotorOrProp: false,
    driveSide: 'LHT',
    source: 'ESTIMATE: 155 cc maxi-scooter dimensions matching GLB',
  },
  motorcycle: {
    id: 'motorcycle',
    displayName: 'Street Motorcycle',
    category: 'two_wheeler',
    glbAssetId: 'veh_street_motorbike',
    lengthM: 2.1,
    widthM: 0.78,
    heightM: 1.12,
    wheelbaseM: 1.38,
    wheelRadiusM: 0.31,
    massKg: 162,
    powerKw: 18,
    topSpeedKmh: 135,
    accelMps2: 5.0,
    brakeMps2: 8.2,
    turningCircleM: 4.6,
    seats: 2,
    doorPositionsLocal: [
      { x: -0.4, y: 0.8, z: -0.1 },
      { x: 0.4, y: 0.8, z: -0.1 },
    ],
    soundProfile: 'single_manual_moto',
    canLean: true,
    hasRotorOrProp: false,
    driveSide: 'LHT',
    source: 'ESTIMATE: typical 200-350 cc street bike',
  },
  police_harley: {
    id: 'police_harley',
    displayName: 'Police Cruiser Motorcycle',
    category: 'two_wheeler',
    glbAssetId: 'veh_police_harley',
    lengthM: 2.32,
    widthM: 0.88,
    heightM: 1.36,
    wheelbaseM: 1.62,
    wheelRadiusM: 0.33,
    massKg: 365,
    powerKw: 65,
    topSpeedKmh: 175,
    accelMps2: 5.2,
    brakeMps2: 8.5,
    turningCircleM: 5.8,
    seats: 1,
    doorPositionsLocal: [
      { x: -0.45, y: 0.78, z: -0.1 },
      { x: 0.45, y: 0.78, z: -0.1 },
    ],
    soundProfile: 'vtwin_police_cruiser',
    canLean: true,
    hasRotorOrProp: false,
    driveSide: 'LHT',
    source: 'ESTIMATE: touring police V-twin cruiser envelope (note: 2026 showcase)',
  },
  porsche_992: {
    id: 'porsche_992',
    displayName: 'Porsche 992 Carrera / GT',
    category: 'car',
    glbAssetId: 'veh_porsche_992',
    lengthM: 4.519,
    widthM: 1.852,
    heightM: 1.298,
    wheelbaseM: 2.45,
    wheelRadiusM: 0.34,
    massKg: 1515,
    powerKw: 283,
    topSpeedKmh: 293,
    accelMps2: 7.4,
    brakeMps2: 11.2,
    turningCircleM: 11.2,
    seats: 2,
    doorPositionsLocal: [
      { x: -0.94, y: 0.4, z: 0.25 },
      { x: 0.94, y: 0.4, z: 0.25 },
    ],
    soundProfile: 'flat6_turbo_sport',
    canLean: false,
    hasRotorOrProp: false,
    driveSide: 'LHT',
    source: 'Manufacturer Porsche 911 (992) Carrera nominal dimensions: 4.519 x 1.852 x 1.298 m, WB 2.450 m (note: 2026 showcase)',
  },
  alfa_stradale: {
    id: 'alfa_stradale',
    displayName: 'Alfa Romeo 33 Stradale',
    category: 'car',
    glbAssetId: 'veh_alfa_stradale',
    lengthM: 4.096,
    widthM: 1.755,
    heightM: 1.123,
    wheelbaseM: 2.35,
    wheelRadiusM: 0.31,
    massKg: 990,
    powerKw: 170,
    topSpeedKmh: 260,
    accelMps2: 6.4,
    brakeMps2: 10.0,
    turningCircleM: 10.8,
    seats: 2,
    doorPositionsLocal: [
      { x: -0.88, y: 0.35, z: 0.2 },
      { x: 0.88, y: 0.35, z: 0.2 },
    ],
    soundProfile: 'v8_classic_exotic',
    canLean: false,
    hasRotorOrProp: false,
    driveSide: 'LHT',
    source: 'ESTIMATE: matched to veh_alfa_stradale GLB envelope (4.10 x 1.76 x 1.12 m)',
  },
  van: {
    id: 'van',
    displayName: 'Utility Delivery Van',
    category: 'heavy',
    glbAssetId: 'veh_city_car_4',
    lengthM: 4.7,
    widthM: 1.88,
    heightM: 2.08,
    wheelbaseM: 2.95,
    wheelRadiusM: 0.35,
    massKg: 2150,
    powerKw: 78,
    topSpeedKmh: 120,
    accelMps2: 2.2,
    brakeMps2: 6.4,
    turningCircleM: 12.0,
    seats: 3,
    doorPositionsLocal: [
      { x: -0.94, y: 0.6, z: 1.1 },
      { x: 0.94, y: 0.6, z: 1.1 },
    ],
    soundProfile: 'diesel_van',
    canLean: false,
    hasRotorOrProp: false,
    driveSide: 'LHT',
    source: 'ESTIMATE: typical Indian light commercial van',
  },
  lorry: {
    id: 'lorry',
    displayName: 'Goods Lorry (6-Wheeler)',
    category: 'heavy',
    glbAssetId: 'veh_tn_setc_bus',
    lengthM: 7.8,
    widthM: 2.45,
    heightM: 3.1,
    wheelbaseM: 4.4,
    wheelRadiusM: 0.49,
    massKg: 9500,
    powerKw: 125,
    topSpeedKmh: 80,
    accelMps2: 1.2,
    brakeMps2: 4.8,
    turningCircleM: 17.5,
    seats: 2,
    doorPositionsLocal: [
      { x: -1.22, y: 0.95, z: 2.8 },
      { x: 1.22, y: 0.95, z: 2.8 },
    ],
    soundProfile: 'heavy_diesel_lorry',
    canLean: false,
    hasRotorOrProp: false,
    driveSide: 'LHT',
    source: 'ESTIMATE: typical Indian rigid medium cargo lorry',
  },
  emu: {
    id: 'emu',
    displayName: 'Suburban Broad-Gauge EMU Coach',
    category: 'rail',
    glbAssetId: null,
    lengthM: 21.336,
    widthM: 3.245,
    heightM: 4.0,
    wheelbaseM: 14.9,
    wheelRadiusM: 0.475,
    massKg: 42000,
    powerKw: 1400,
    topSpeedKmh: 80,
    accelMps2: 0.8,
    brakeMps2: 0.9,
    turningCircleM: 240.0,
    seats: 100,
    doorPositionsLocal: [
      { x: -1.62, y: 0.84, z: 5.0 },
      { x: 1.62, y: 0.84, z: 5.0 },
    ],
    soundProfile: 'electric_emu_traction',
    canLean: false,
    hasRotorOrProp: false,
    driveSide: 'LHT',
    source: 'IRSOD / ICF BG coach 21.336 x 3.245 m (mass/power/wheelRadius: ESTIMATE)',
  },
  metro_train: {
    id: 'metro_train',
    displayName: 'CMRL Standard-Gauge Metro Coach',
    category: 'rail',
    glbAssetId: null,
    lengthM: 22.6,
    widthM: 2.9,
    heightM: 3.9,
    wheelbaseM: 15.7,
    wheelRadiusM: 0.43,
    massKg: 38000,
    powerKw: 1200,
    topSpeedKmh: 80,
    accelMps2: 1.0,
    brakeMps2: 1.1,
    turningCircleM: 200.0,
    seats: 50,
    doorPositionsLocal: [
      { x: -1.45, y: 1.05, z: 5.2 },
      { x: 1.45, y: 1.05, z: 5.2 },
    ],
    soundProfile: 'modern_metro_vvvf',
    canLean: false,
    hasRotorOrProp: false,
    driveSide: 'LHT',
    source: 'chennaimetrorail.org 22.6 x 2.9 x 3.9 m coach (mass/power/wheelRadius: ESTIMATE)',
  },
  helicopter: {
    id: 'helicopter',
    displayName: 'Marina Attack Chopper',
    category: 'air',
    glbAssetId: 'veh_attack_heli',
    lengthM: 18.68,
    widthM: 16.75,
    heightM: 6.39,
    wheelbaseM: 4.5,
    wheelRadiusM: 0.35,
    massKg: 5400,
    powerKw: 1450,
    topSpeedKmh: 265,
    accelMps2: 6.2,
    brakeMps2: 5.5,
    turningCircleM: 12.0,
    seats: 2,
    doorPositionsLocal: [
      { x: -1.1, y: 1.2, z: 2.2 },
      { x: 1.1, y: 1.2, z: 2.2 },
    ],
    soundProfile: 'turbine_rotor_chop',
    canLean: true,
    hasRotorOrProp: true,
    driveSide: 'LHT',
    source: 'ESTIMATE: matched to veh_attack_heli GLB envelope (16.75 x 6.39 x 18.68 m)',
  },
  aeroplane: {
    id: 'aeroplane',
    displayName: 'Coastal Twin-Prop Aeroplane',
    category: 'air',
    glbAssetId: 'veh_aeroplane',
    lengthM: 49.55,
    widthM: 41.91,
    heightM: 11.64,
    wheelbaseM: 14.0,
    wheelRadiusM: 0.65,
    massKg: 18000,
    powerKw: 3800,
    topSpeedKmh: 460,
    accelMps2: 4.5,
    brakeMps2: 4.0,
    turningCircleM: 85.0,
    seats: 6,
    doorPositionsLocal: [
      { x: -2.2, y: 2.6, z: 8.5 },
    ],
    soundProfile: 'turboprop_twin',
    canLean: true,
    hasRotorOrProp: true,
    driveSide: 'LHT',
    source: 'ESTIMATE: matched to veh_aeroplane GLB envelope (41.91 x 11.64 x 49.55 m)',
  },
};

export const ALL_VEHICLE_SPEC_LIST: readonly VehicleDataSpec[] = Object.values(VEHICLE_SPECS);

/** Exact wheel spin angular velocity (`ω = v / r`) in rad/s. */
export function wheelAngularVelocityRadPerSec(speedMps: number, wheelRadiusM: number): number {
  return speedMps / Math.max(0.05, wheelRadiusM);
}

/** Realistic two-wheeler counter-steering lean angle clamped to ±38°. */
export function computeTwoWheelerLeanRad(
  speedMps: number,
  steerAngleRad: number,
  wheelbaseM: number
): number {
  const g = 9.81;
  const latAccel = (speedMps * speedMps * Math.tan(steerAngleRad)) / Math.max(0.5, wheelbaseM);
  const maxLean = (38 * Math.PI) / 180;
  return Math.max(-maxLean, Math.min(maxLean, Math.atan(latAccel / g)));
}

/** Simple Hooke-law suspension compression offset in metres (clamped ±0.12 m). */
export function computeSuspensionOffsetM(
  verticalForceN: number,
  springRateNPerM = 35000
): number {
  const disp = verticalForceN / Math.max(1000, springRateNPerM);
  return Math.max(-0.12, Math.min(0.12, disp));
}
