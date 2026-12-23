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

  public startBriefing(missionId: string): boolean {
    const spec = CHENNAI_GTA_STORY_MISSIONS.find((m) => m.id === missionId);
    if (!spec) return false;
    this.mission = spec;
    this.state = 'briefing';
    this.objectiveIndex = 0;
    this.remainingSec = spec.objectives[0]?.timerSec ?? null;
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
