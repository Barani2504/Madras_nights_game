import {
  type FloatingOriginState,
  chennaiLatLonToMacroWorld,
  isWithinRebasedRadius,
} from '../world/worldCoords';

/**
 * chennaiStorySystem.ts — Data-Driven GTA: San Andreas–Style Mission State Machine,
 * 10-Mission Greater Chennai Storyline (Z0–Z7), Side Activities & Police Escalation.
 *
 * Pure module (zero DOM / fetch) designed to coexist cleanly alongside legacy `missions.ts`
 * IDs and preserve 100% save compatibility.
 */

export type MissionStateKind = 'available' | 'briefing' | 'active' | 'passed' | 'failed';

export type StoryObjectiveKind =
  | 'go_to'
  | 'enter_vehicle'
  | 'escort'
  | 'chase_target'
  | 'evade_wanted'
  | 'deliver'
  | 'checkpoint_race'
  | 'reach_safehouse';

export interface StoryObjectiveSpec {
  readonly id: string;
  readonly kind: StoryObjectiveKind;
  readonly label: string;
  readonly tamilHint?: string;
  readonly lat: number;
  readonly lon: number;
  readonly triggerRadiusWu: number;
  readonly timerSec?: number;
  readonly wantedStarsOnStart?: number;
}

export interface ChennaiStoryMissionSpec {
  readonly id: string;
  readonly act: 1 | 2 | 3;
  readonly title: string;
  readonly tamilSubtitle: string;
  readonly zoneIds: readonly (0 | 1 | 2 | 3 | 4 | 5 | 6 | 7)[];
  readonly era: 'both' | '2026';
  readonly cashReward: number;
  readonly respectReward: number;
  readonly unlocksSafehouseId?: string;
  readonly objectives: readonly StoryObjectiveSpec[];
}

/** Verified WGS-84 Anchor Registry from Mission Design Document v1.0 (Z0–Z7). */
export const CHENNAI_MISSION_ANCHORS = {
  marina_beach: { zoneId: 'Z2', lat: 13.05558, lon: 80.28370 },
  marina_lighthouse: { zoneId: 'Z2', lat: 13.04500, lon: 80.27680 },
  kapaleeshwarar: { zoneId: 'Z2', lat: 13.03373, lon: 80.26979 },
  santhome_basilica: { zoneId: 'Z2', lat: 13.03357, lon: 80.27782 },
  chennai_central: { zoneId: 'Z3', lat: 13.08270, lon: 80.27070 },
  chennai_port: { zoneId: 'Z1', lat: 13.08441, lon: 80.28990 },
  chennai_egmore: { zoneId: 'Z3', lat: 13.07800, lon: 80.26160 },
  pondy_bazaar: { zoneId: 'Z0', lat: 13.04008, lon: 80.24125 },
  t_nagar_core: { zoneId: 'Z0', lat: 13.04180, lon: 80.23410 },
  koyambedu_cmbt: { zoneId: 'Z4', lat: 13.06670, lon: 80.20000 },
  kathipara_jct: { zoneId: 'Z5', lat: 13.00722, lon: 80.20389 },
  tidel_park: { zoneId: 'Z6', lat: 12.98963, lon: 80.24888 },
  vomm_rwy07: { zoneId: 'Z7', lat: 12.98439, lon: 80.15278, headingDeg: 68.8 },
  vomm_rwy25: { zoneId: 'Z7', lat: 12.99606, lon: 80.18433, headingDeg: 248.8 },
  vomm_arp: { zoneId: 'Z7', lat: 12.99000, lon: 80.16930 },
} as const;

export interface MissionStage {
  id: string;
  type: Exclude<StoryObjectiveKind, 'escort'> | 'escort';
  labelEn: string;
  labelTa?: string;
  zoneId: 'Z0' | 'Z1' | 'Z2' | 'Z3' | 'Z4' | 'Z5' | 'Z6' | 'Z7';
  lat: number;
  lon: number;
  radiusM: number;
  timerSec?: number;
  wantedStars?: 0 | 1 | 2 | 3 | 4 | 5;
  periodVariant1987?: Partial<Pick<MissionStage, 'labelEn' | 'labelTa'>>;
}

export interface MissionDef {
  id: string;
  act: 1 | 2 | 3;
  titleEn: string;
  titleTa?: string;
  prerequisiteIds: string[];
  recommendedVehicle?: string;
  rewardCash: number;
  rewardRespect: number;
  unlocksSafehouseId?: string;
  stages: MissionStage[];
}

/** Resolves period-aware stage wording so M09 switches cleanly between 2026 Tidel Park and 1987 depot. */
export function resolveMissionStageForPeriod(stage: MissionStage, period: '1987' | '2026'): MissionStage {
  if (period === '1987' && stage.periodVariant1987) {
    return { ...stage, ...stage.periodVariant1987 };
  }
  return stage;
}

/** Canonical 3-stage Mission Design Document v1.0 definitions (M01–M10). */
export const CHENNAI_MISSION_DEFS: readonly MissionDef[] = [
  {
    id: 'act1_marina_intro',
    act: 1,
    titleEn: 'First Shift at Marina',
    titleTa: 'முதல் ஷிப்ட் · Marina',
    prerequisiteIds: [],
    recommendedVehicle: 'veh_city_car_1',
    rewardCash: 15000,
    rewardRespect: 100,
    unlocksSafehouseId: 'marina_safehouse',
    stages: [
      { id: 's1', type: 'go_to', labelEn: 'Enter starter ride on Kamarajar Salai', zoneId: 'Z2', lat: 13.05558, lon: 80.28370, radiusM: 22, wantedStars: 0 },
      { id: 's2', type: 'checkpoint_race', labelEn: 'Cruise past Lighthouse & Santhome Basilica', zoneId: 'Z2', lat: 13.04500, lon: 80.27680, radiusM: 32, wantedStars: 0 },
      { id: 's3', type: 'deliver', labelEn: 'Deliver courier parcel to Chennai Central portico', labelTa: 'சென்னை சென்ட்ரல்', zoneId: 'Z3', lat: 13.08270, lon: 80.27070, radiusM: 34, wantedStars: 0 },
    ],
  },
  {
    id: 'act1_kothavalchavadi',
    act: 1,
    titleEn: 'Kothavalchavadi Run',
    titleTa: 'கொத்தவால்சாவடி ஓட்டம்',
    prerequisiteIds: ['act1_marina_intro'],
    recommendedVehicle: 'veh_raider_moto',
    rewardCash: 25000,
    rewardRespect: 150,
    stages: [
      { id: 's1', type: 'go_to', labelEn: 'Collect three wholesale crates in George Town', zoneId: 'Z1', lat: 13.09550, lon: 80.28350, radiusM: 28 },
      { id: 's2', type: 'chase_target', labelEn: 'Intercept rival runner through narrow bazaar lanes', zoneId: 'Z1', lat: 13.08900, lon: 80.28560, radiusM: 28 },
      { id: 's3', type: 'evade_wanted', labelEn: 'Lose 1-star pursuit & deliver to Kapaleeshwarar Mada St', zoneId: 'Z2', lat: 13.03373, lon: 80.26979, radiusM: 30, wantedStars: 1 },
    ],
  },
  {
    id: 'act1_harbour_drop',
    act: 1,
    titleEn: 'Midnight Ferry',
    titleTa: 'நள்ளிரவு துறைமுகம்',
    prerequisiteIds: ['act1_kothavalchavadi'],
    rewardCash: 40000,
    rewardRespect: 200,
    stages: [
      { id: 's1', type: 'enter_vehicle', labelEn: 'Steal marked cargo vehicle at Chennai Port', zoneId: 'Z1', lat: 13.08441, lon: 80.28990, radiusM: 34, timerSec: 210 },
      { id: 's2', type: 'deliver', labelEn: 'Run coastal stretch past Marina Promenade', zoneId: 'Z2', lat: 13.05558, lon: 80.28370, radiusM: 34 },
      { id: 's3', type: 'reach_safehouse', labelEn: 'Ditch cargo at Nochikuppam & return to safehouse', zoneId: 'Z2', lat: 13.03650, lon: 80.28020, radiusM: 30 },
    ],
  },
  {
    id: 'act1_egmore_ambush',
    act: 1,
    titleEn: 'Egmore Signal',
    titleTa: 'எழும்பூர் சிக்னல்',
    prerequisiteIds: ['act1_harbour_drop'],
    rewardCash: 60000,
    rewardRespect: 300,
    unlocksSafehouseId: 'safehouse_tnagar',
    stages: [
      { id: 's1', type: 'go_to', labelEn: 'Meet informant at Egmore Station concourse', zoneId: 'Z3', lat: 13.07800, lon: 80.26160, radiusM: 30, wantedStars: 2 },
      { id: 's2', type: 'evade_wanted', labelEn: 'Escape across Napier Bridge before lockdown', zoneId: 'Z3', lat: 13.06890, lon: 80.28440, radiusM: 36, wantedStars: 2 },
      { id: 's3', type: 'reach_safehouse', labelEn: 'Clear heat at Marina Safehouse', zoneId: 'Z2', lat: 13.05558, lon: 80.28370, radiusM: 34 },
    ],
  },
  {
    id: 'act2_pondy_bazaar',
    act: 2,
    titleEn: 'Pondy Bazaar Debt',
    titleTa: 'பாண்டி பஜார் கடன்',
    prerequisiteIds: ['act1_egmore_ambush'],
    recommendedVehicle: 'veh_raider_moto',
    rewardCash: 80000,
    rewardRespect: 350,
    stages: [
      { id: 's1', type: 'go_to', labelEn: 'Enter Pondy Bazaar pedestrian corridor', zoneId: 'Z0', lat: 13.04008, lon: 80.24125, radiusM: 28 },
      { id: 's2', type: 'chase_target', labelEn: 'Chase fleeing courier along Usman Rd / Anna Salai', zoneId: 'Z0', lat: 13.04180, lon: 80.23410, radiusM: 30 },
      { id: 's3', type: 'deliver', labelEn: 'Drop recovered ledger at T. Nagar Safehouse', zoneId: 'Z0', lat: 13.04220, lon: 80.23560, radiusM: 28 },
    ],
  },
  {
    id: 'act2_koyambedu_convoy',
    act: 2,
    titleEn: 'Koyambedu Night Convoy',
    titleTa: 'கோயம்பேடு இரவு கான்வாய்',
    prerequisiteIds: ['act2_pondy_bazaar'],
    rewardCash: 110000,
    rewardRespect: 400,
    stages: [
      { id: 's1', type: 'go_to', labelEn: 'Intercept night convoy near Koyambedu CMBT', zoneId: 'Z4', lat: 13.06670, lon: 80.20000, radiusM: 36 },
      { id: 's2', type: 'enter_vehicle', labelEn: 'Hijack lead van over Koyambedu Parclo flyover', zoneId: 'Z4', lat: 13.07050, lon: 80.20390, radiusM: 36 },
      { id: 's3', type: 'deliver', labelEn: 'Stash van at T. Nagar lockup', zoneId: 'Z0', lat: 13.04180, lon: 80.23410, radiusM: 30 },
    ],
  },
  {
    id: 'act2_tower_park',
    act: 2,
    titleEn: 'Tower Park Swap',
    titleTa: 'டவர் பார்க் மாற்றம்',
    prerequisiteIds: ['act2_koyambedu_convoy'],
    recommendedVehicle: 'veh_police_harley',
    rewardCash: 150000,
    rewardRespect: 500,
    unlocksSafehouseId: 'safehouse_omr',
    stages: [
      { id: 's1', type: 'go_to', labelEn: 'Reach Anna Nagar Tower Park drop point', zoneId: 'Z4', lat: 13.08500, lon: 80.21010, radiusM: 32, wantedStars: 3 },
      { id: 's2', type: 'evade_wanted', labelEn: 'Break 3-star sting & lose patrol bikes', zoneId: 'Z4', lat: 13.07800, lon: 80.20800, radiusM: 36, wantedStars: 3 },
      { id: 's3', type: 'deliver', labelEn: 'Respray & clear heat at Koyambedu Garage', zoneId: 'Z4', lat: 13.07150, lon: 80.20550, radiusM: 34 },
    ],
  },
  {
    id: 'act3_kathipara_lockdown',
    act: 3,
    titleEn: 'Kathipara Lockdown',
    titleTa: 'கத்திப்பாரா முற்றுகை',
    prerequisiteIds: ['act2_tower_park'],
    recommendedVehicle: 'veh_porsche_992',
    rewardCash: 200000,
    rewardRespect: 600,
    stages: [
      { id: 's1', type: 'go_to', labelEn: 'Approach Kathipara Cloverleaf in coupe', zoneId: 'Z5', lat: 13.00722, lon: 80.20389, radiusM: 40, wantedStars: 4 },
      { id: 's2', type: 'evade_wanted', labelEn: 'Escape 4-star cordon via Adyar / Madhya Kailash', zoneId: 'Z5', lat: 13.00670, lon: 80.24750, radiusM: 42, wantedStars: 4 },
      { id: 's3', type: 'deliver', labelEn: 'Hide getaway car at Guindy Chop Shop', zoneId: 'Z5', lat: 13.00520, lon: 80.22150, radiusM: 34 },
    ],
  },
  {
    id: 'act3_tidel_park',
    act: 3,
    titleEn: 'Tidel Park Server Heist',
    titleTa: 'டைடல் பார்க் கொள்ளை',
    prerequisiteIds: ['act3_kathipara_lockdown'],
    rewardCash: 300000,
    rewardRespect: 750,
    stages: [
      {
        id: 's1',
        type: 'go_to',
        labelEn: 'Infiltrate Tidel Park glass atrium service bay',
        labelTa: 'டைடல் பார்க்',
        zoneId: 'Z6',
        lat: 12.98963,
        lon: 80.24888,
        radiusM: 38,
        periodVariant1987: {
          labelEn: 'Infiltrate Taramani Industrial Data Depot',
          labelTa: 'தரமணி தொழிற்பேட்டை',
        },
      },
      { id: 's2', type: 'checkpoint_race', labelEn: 'Outrun interceptors down OMR toward Meenambakkam', zoneId: 'Z6', lat: 12.96110, lon: 80.24460, radiusM: 42, timerSec: 300 },
      { id: 's3', type: 'deliver', labelEn: 'Deliver drives to Chennai Airport perimeter gate', zoneId: 'Z7', lat: 12.99000, lon: 80.16930, radiusM: 46 },
    ],
  },
  {
    id: 'act3_runway_07_finale',
    act: 3,
    titleEn: 'Runway 07',
    titleTa: 'ரன்வே 07 · இறுதிப் பயணம்',
    prerequisiteIds: ['act3_tidel_park'],
    recommendedVehicle: 'veh_aeroplane',
    rewardCash: 500000,
    rewardRespect: 1500,
    stages: [
      { id: 's1', type: 'go_to', labelEn: 'Breach 5-star Airport cordon', zoneId: 'Z7', lat: 12.99000, lon: 80.16930, radiusM: 48, wantedStars: 5 },
      { id: 's2', type: 'enter_vehicle', labelEn: 'Board aircraft aligned on Runway 07 (68.8°)', zoneId: 'Z7', lat: 12.98439, lon: 80.15278, radiusM: 52 },
      { id: 's3', type: 'checkpoint_race', labelEn: 'Fly over Chennai skyline & land at Marina Beach', zoneId: 'Z2', lat: 13.05558, lon: 80.28370, radiusM: 68 },
    ],
  },
] as const;

export const CHENNAI_GTA_STORY_MISSIONS: readonly ChennaiStoryMissionSpec[] = [
  // Act 1 — Marina & George Town (Z2 / Z1 / Z3)
  {
    id: 'sa_01_first_shift',
    act: 1,
    title: 'First Shift at Marina',
    tamilSubtitle: 'முதல் ஷிப்ட் · Marina → Central',
    zoneIds: [2, 3],
    era: 'both',
    cashReward: 500,
    respectReward: 10,
    unlocksSafehouseId: 'safehouse_marina',
    objectives: [
      { id: 'o1', kind: 'enter_vehicle', label: 'Get in a ride at Marina Promenade', lat: 13.0500, lon: 80.2824, triggerRadiusWu: 28 },
      { id: 'o2', kind: 'go_to', label: 'Drive to Chennai Central Station', tamilHint: 'சென்னை சென்ட்ரல்', lat: 13.0825, lon: 80.2750, triggerRadiusWu: 42 },
    ],
  },
  {
    id: 'sa_02_kothavalchavadi_run',
    act: 1,
    title: 'Kothavalchavadi Run',
    tamilSubtitle: 'கொத்தவால்சாவடி · Bazaar Pickup',
    zoneIds: [1],
    era: 'both',
    cashReward: 750,
    respectReward: 15,
    objectives: [
      { id: 'o1', kind: 'deliver', label: 'Pick up spice crates at George Town', lat: 13.0955, lon: 80.2835, triggerRadiusWu: 36 },
      { id: 'o2', kind: 'go_to', label: "Drop off at Parry's Corner", lat: 13.0890, lon: 80.2856, triggerRadiusWu: 36, timerSec: 120 },
    ],
  },
  {
    id: 'sa_03_midnight_ferry',
    act: 1,
    title: 'Midnight Ferry',
    tamilSubtitle: 'நள்ளிரவு துறைமுகம் · Harbour Dock Drop',
    zoneIds: [1, 2],
    era: 'both',
    cashReward: 1000,
    respectReward: 20,
    objectives: [
      { id: 'o1', kind: 'deliver', label: 'Race manifest to Chennai Harbour gate', lat: 13.0972, lon: 80.2965, triggerRadiusWu: 44, timerSec: 95 },
      { id: 'o2', kind: 'reach_safehouse', label: 'Return to Marina Safehouse', lat: 13.0500, lon: 80.2824, triggerRadiusWu: 38 },
    ],
  },
  {
    id: 'sa_04_egmore_signal',
    act: 1,
    title: 'Egmore Signal',
    tamilSubtitle: 'எழும்பூர் சிக்னல் · Rail Ambush',
    zoneIds: [3],
    era: 'both',
    cashReward: 1200,
    respectReward: 25,
    objectives: [
      { id: 'o1', kind: 'go_to', label: 'Meet informant near Egmore Station', lat: 13.0794, lon: 80.2567, triggerRadiusWu: 38, wantedStarsOnStart: 2 },
      { id: 'o2', kind: 'evade_wanted', label: 'Shake the 2-star pursuit or hit Pudupet Garage', lat: 13.0685, lon: 80.2662, triggerRadiusWu: 40 },
    ],
  },
  // Act 2 — T. Nagar & Anna Nagar (Z0 / Z4)
  {
    id: 'sa_05_pondy_bazaar_debt',
    act: 2,
    title: 'Pondy Bazaar Debt',
    tamilSubtitle: 'பாண்டி பஜார் · Bike Weave',
    zoneIds: [0],
    era: 'both',
    cashReward: 1500,
    respectReward: 30,
    unlocksSafehouseId: 'safehouse_tnagar',
    objectives: [
      { id: 'o1', kind: 'chase_target', label: 'Intercept the fleeing courier on Pondy Bazaar', lat: 13.0414, lon: 80.2382, triggerRadiusWu: 38 },
      { id: 'o2', kind: 'reach_safehouse', label: 'Stash cash at T. Nagar Flat', lat: 13.0422, lon: 80.2356, triggerRadiusWu: 32 },
    ],
  },
  {
    id: 'sa_06_koyambedu_convoy',
    act: 2,
    title: 'Koyambedu Night Convoy',
    tamilSubtitle: 'கோயம்பேடு · Parclo Escort',
    zoneIds: [4],
    era: 'both',
    cashReward: 1800,
    respectReward: 35,
    objectives: [
      { id: 'o1', kind: 'escort', label: 'Escort night truck past Koyambedu Flyover', lat: 13.0705, lon: 80.2039, triggerRadiusWu: 45 },
      { id: 'o2', kind: 'deliver', label: 'Park convoy at Koyambedu Garage', lat: 13.0715, lon: 80.2055, triggerRadiusWu: 36 },
    ],
  },
  {
    id: 'sa_07_tower_park_swap',
    act: 2,
    title: 'Tower Park Swap',
    tamilSubtitle: 'டவர் பார்க் · 3-Star Heat Drop',
    zoneIds: [4],
    era: 'both',
    cashReward: 2200,
    respectReward: 40,
    unlocksSafehouseId: 'safehouse_annanagar',
    objectives: [
      { id: 'o1', kind: 'go_to', label: 'Exchange briefcase at Anna Nagar Tower Park', lat: 13.0850, lon: 80.2101, triggerRadiusWu: 38, wantedStarsOnStart: 3 },
      { id: 'o2', kind: 'evade_wanted', label: 'Respray & lose heat at Koyambedu Garage', lat: 13.0715, lon: 80.2055, triggerRadiusWu: 40 },
    ],
  },
  // Act 3 — Guindy, OMR & Airport (Z5 / Z6 / Z7)
  {
    id: 'sa_08_kathipara_lockdown',
    act: 3,
    title: 'Kathipara Lockdown',
    tamilSubtitle: 'கத்திப்பாரா · Cloverleaf Escape',
    zoneIds: [5],
    era: 'both',
    cashReward: 2800,
    respectReward: 50,
    objectives: [
      { id: 'o1', kind: 'checkpoint_race', label: 'Break through Kathipara Interchange', lat: 13.0072, lon: 80.2036, triggerRadiusWu: 48, wantedStarsOnStart: 3 },
      { id: 'o2', kind: 'go_to', label: 'Regroup at Guindy Helipad', lat: 13.0052, lon: 80.2215, triggerRadiusWu: 42 },
    ],
  },
  {
    id: 'sa_09_tidel_server_heist',
    act: 3,
    title: 'Tidel Park Server Heist',
    tamilSubtitle: 'டைடல் பார்க் · OMR Toll Smash',
    zoneIds: [6],
    era: '2026',
    cashReward: 3500,
    respectReward: 65,
    unlocksSafehouseId: 'safehouse_omr',
    objectives: [
      { id: 'o1', kind: 'go_to', label: 'Infiltrate Tidel Park Plaza', lat: 12.98969, lon: 80.24873, triggerRadiusWu: 44, wantedStarsOnStart: 4 },
      { id: 'o2', kind: 'checkpoint_race', label: 'Blast through OMR Toll Plaza', lat: 12.9611, lon: 80.2446, triggerRadiusWu: 48, timerSec: 90 },
    ],
  },
  {
    id: 'sa_10_runway_07',
    act: 3,
    title: 'Runway 07',
    tamilSubtitle: 'ரன்வே 07 · Sky Escape to Marina',
    zoneIds: [7, 2],
    era: 'both',
    cashReward: 6000,
    respectReward: 100,
    objectives: [
      { id: 'o1', kind: 'enter_vehicle', label: 'Board the Sky Plane at Runway 07', lat: 12.9941, lon: 80.1709, triggerRadiusWu: 55 },
      { id: 'o2', kind: 'reach_safehouse', label: 'Fly over Chennai & land at Marina Beach', lat: 13.0462, lon: 80.2836, triggerRadiusWu: 68 },
    ],
  },
] as const;

export interface SideActivitySpec {
  readonly id: string;
  readonly kind: 'auto_fare' | 'street_race' | 'courier_express';
  readonly label: string;
  readonly zoneIds: readonly (0 | 1 | 2 | 3 | 4 | 5 | 6 | 7)[];
  readonly basePay: number;
}

export const CHENNAI_SIDE_ACTIVITIES: readonly SideActivitySpec[] = [
  { id: 'side_auto_fare', kind: 'auto_fare', label: 'Auto / Taxi Fare Streak', zoneIds: [0, 1, 2, 3], basePay: 180 },
  { id: 'side_race_marina', kind: 'street_race', label: 'Marina Beach Sprint', zoneIds: [2], basePay: 900 },
  { id: 'side_race_anna', kind: 'street_race', label: 'Anna Salai Midnight Drag', zoneIds: [0], basePay: 1100 },
  { id: 'side_race_kathipara', kind: 'street_race', label: 'Kathipara Loop Time Trial', zoneIds: [5], basePay: 1400 },
  { id: 'side_race_omr', kind: 'street_race', label: 'OMR IT Corridor Run', zoneIds: [6], basePay: 1600 },
  { id: 'side_courier', kind: 'courier_express', label: 'Tiffin / Courier Express', zoneIds: [0, 1, 3, 4], basePay: 350 },
] as const;

export interface PoliceEscalationTier {
  readonly stars: 1 | 2 | 3 | 4 | 5;
  readonly patrolBikes: number;
  readonly interceptors: number;
  readonly roadblocks: number;
  readonly cooldownSec: number;
}

export const POLICE_ESCALATION_TABLE: readonly PoliceEscalationTier[] = [
  { stars: 1, patrolBikes: 1, interceptors: 0, roadblocks: 0, cooldownSec: 18 },
  { stars: 2, patrolBikes: 2, interceptors: 1, roadblocks: 0, cooldownSec: 28 },
  { stars: 3, patrolBikes: 2, interceptors: 2, roadblocks: 1, cooldownSec: 40 },
  { stars: 4, patrolBikes: 3, interceptors: 3, roadblocks: 2, cooldownSec: 55 },
  { stars: 5, patrolBikes: 4, interceptors: 4, roadblocks: 3, cooldownSec: 75 },
] as const;

export interface MissionRunnerSnapshot {
  missionId: string | null;
  state: MissionStateKind;
  objectiveIndex: number;
  totalObjectives: number;
  objectiveLabel: string;
  targetMacroX: number;
  targetMacroZ: number;
  remainingSec: number | null;
}

/**
 * Pure deterministic GTA-style mission runner using `isWithinRebasedRadius`
 * so mission triggers remain 100% invariant across floating-origin rebasing jumps.
 */
export class ChennaiMissionRunner {
  private mission: ChennaiStoryMissionSpec | null = null;
  private state: MissionStateKind = 'available';
  private objectiveIndex = 0;
  private remainingSec: number | null = null;
  private readonly wuPerM: number;

  constructor(wuPerM = 1.35) {
    this.wuPerM = wuPerM;
  }

  public startBriefing(missionId: string, period: '1987' | '2026' = '1987'): boolean {
    const legacySpec = CHENNAI_GTA_STORY_MISSIONS.find((m) => m.id === missionId);
    if (legacySpec) {
      this.mission = legacySpec;
      this.state = 'briefing';
      this.objectiveIndex = 0;
      this.remainingSec = legacySpec.objectives[0]?.timerSec ?? null;
      return true;
    }
    const defSpec = CHENNAI_MISSION_DEFS.find((m) => m.id === missionId);
    if (!defSpec) return false;
    this.mission = {
      id: defSpec.id,
      act: defSpec.act,
      title: defSpec.titleEn,
      tamilSubtitle: defSpec.titleTa ?? defSpec.titleEn,
      zoneIds: defSpec.stages.map((s) => Number(s.zoneId.slice(1)) as 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7),
      era: defSpec.id === 'act3_tidel_park' ? '2026' : 'both',
      cashReward: defSpec.rewardCash,
      respectReward: defSpec.rewardRespect,
      unlocksSafehouseId: defSpec.unlocksSafehouseId,
      objectives: defSpec.stages.map((st) => {
        const resolved = resolveMissionStageForPeriod(st, period);
        return {
          id: resolved.id,
          kind: resolved.type,
          label: resolved.labelEn,
          tamilHint: resolved.labelTa,
          lat: resolved.lat,
          lon: resolved.lon,
          triggerRadiusWu: resolved.radiusM * this.wuPerM,
          timerSec: resolved.timerSec,
          wantedStarsOnStart: resolved.wantedStars,
        };
      }),
    };
    this.state = 'briefing';
    this.objectiveIndex = 0;
    this.remainingSec = this.mission.objectives[0]?.timerSec ?? null;
    return true;
  }

  public activate(): boolean {
    if (!this.mission || this.state !== 'briefing') return false;
    this.state = 'active';
    return true;
  }

  public fail(): void {
    if (this.mission && (this.state === 'active' || this.state === 'briefing')) {
      this.state = 'failed';
    }
  }

  public retry(): boolean {
    if (!this.mission || this.state !== 'failed') return false;
    this.state = 'active';
    this.objectiveIndex = 0;
    this.remainingSec = this.mission.objectives[0]?.timerSec ?? null;
    return true;
  }

  public step(
    origin: FloatingOriginState,
    actorMacroX: number,
    actorMacroZ: number,
    dtSec: number
  ): { advanced: boolean; passed: boolean; failed: boolean } {
    if (!this.mission || this.state !== 'active') {
      return { advanced: false, passed: false, failed: false };
    }
    if (this.remainingSec !== null) {
      this.remainingSec = Math.max(0, this.remainingSec - dtSec);
      if (this.remainingSec <= 0) {
        this.state = 'failed';
        return { advanced: false, passed: false, failed: true };
      }
    }
    const obj = this.mission.objectives[this.objectiveIndex];
    const target = chennaiLatLonToMacroWorld(obj.lat, obj.lon, this.wuPerM);
    const check = isWithinRebasedRadius(
      origin,
      actorMacroX,
      actorMacroZ,
      target.x,
      target.z,
      obj.triggerRadiusWu
    );
    if (!check.inside) {
      return { advanced: false, passed: false, failed: false };
    }
    if (this.objectiveIndex + 1 >= this.mission.objectives.length) {
      this.state = 'passed';
      return { advanced: true, passed: true, failed: false };
    }
    this.objectiveIndex++;
    this.remainingSec = this.mission.objectives[this.objectiveIndex].timerSec ?? null;
    return { advanced: true, passed: false, failed: false };
  }

  public getSnapshot(): MissionRunnerSnapshot {
    if (!this.mission) {
      return {
        missionId: null,
        state: 'available',
        objectiveIndex: 0,
        totalObjectives: 0,
        objectiveLabel: '',
        targetMacroX: 0,
        targetMacroZ: 0,
        remainingSec: null,
      };
    }
    const obj = this.mission.objectives[Math.min(this.objectiveIndex, this.mission.objectives.length - 1)];
    const target = chennaiLatLonToMacroWorld(obj.lat, obj.lon, this.wuPerM);
    return {
      missionId: this.mission.id,
      state: this.state,
      objectiveIndex: this.objectiveIndex,
      totalObjectives: this.mission.objectives.length,
      objectiveLabel: obj.label,
      targetMacroX: target.x,
      targetMacroZ: target.z,
      remainingSec: this.remainingSec,
    };
  }
}
