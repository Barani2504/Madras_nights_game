import { LANDMARK_BY_ID, type ChennaiLandmarkSpec } from '../world/landmarks';
import type { RegionId } from '../world/regions';

/**
 * chennaiCampaign1987.ts — Complete 36-Mission Fictional 1987 Chennai (Madras) Campaign
 *
 * Content Note: All characters, gangs, crews, officials, and plots are strictly FICTIONAL.
 * Real Chennai landmarks and neighbourhoods are used purely as geographic locations.
 * No real people, caste/religion/community groups, or real slum areas are portrayed as criminal turf.
 */

export type CampaignObjectiveType =
  | 'GO_TO'
  | 'DELIVER'
  | 'KILL_TARGET'
  | 'ESCORT'
  | 'STEALTH'
  | 'RACE_CHECKPOINTS'
  | 'FOLLOW'
  | 'DEFEND_WAVES'
  | 'TIMED_MULTI_DELIVERY'
  // Stage 3 new objective types
  | 'TAIL_VEHICLE'
  | 'CHASE_ON_TRAIN'
  | 'SABOTAGE'
  | 'SMUGGLE_BY_BOAT'
  | 'PHOTO_SURVEILLANCE'
  | 'BLEND_IN_CROWD'
  | 'FLY_TO';

export type MissionStyleTag = 'driving' | 'on_foot' | 'stealth_social' | 'set_piece';

export interface FictionalCharacter {
  readonly id: string;
  readonly name: string;
  readonly role: string;
  readonly arc: 'mentor' | 'fixer' | 'rival' | 'corrupt_official' | 'film_industry' | 'harbour_smuggling';
  readonly homeRegion: RegionId;
  readonly sampleLineEn: string;
  readonly i18nKey: string;
}

export interface CampaignObjective {
  readonly type: CampaignObjectiveType;
  readonly landmarkId: string;
  readonly labelEn: string;
  readonly i18nKey: string;
  readonly timerSec?: number;
}

export interface CampaignMission {
  readonly id: string;
  readonly chapter: 1 | 2 | 3 | 4 | 5 | 6;
  readonly chapterId: string;
  readonly regionId: RegionId;
  readonly title: string;
  readonly giverId: string;
  readonly style: MissionStyleTag;
  readonly startLandmarkId: string;
  readonly endLandmarkId: string;
  readonly cutsceneTargets: readonly string[];
  readonly objectives: readonly CampaignObjective[];
  readonly checkpoints: readonly string[];
  readonly failReasons: readonly string[];
  readonly goldCriteria: string;
  readonly rewardInr: number;
  readonly respectBonus: number;
  readonly unlocksRegionId?: RegionId;
  readonly openingLineEn: string;
  readonly dialogueI18nKey: string;
}

export const CAMPAIGN_CONTENT_NOTICE =
  'All characters, gangs, crews, officials, and storylines in Marina Nights are entirely fictional. ' +
  'Real Chennai streets and landmarks serve solely as geographic settings. No real community, caste, ' +
  'religion, or real informal settlement is depicted as criminal turf.';

export const CAMPAIGN_CAST: readonly FictionalCharacter[] = [
  { id: 'kai', name: 'Kai Sundaram', role: 'Protagonist (Returning Driver)', arc: 'mentor', homeRegion: 'marina_mylapore', sampleLineEn: 'One night by the lighthouse, and the whole coast remembers my name.', i18nKey: 'cast.kai.line1' },
  { id: 'mani_anna', name: 'Mani Annadurai', role: 'Retired Lighthouse Mechanic', arc: 'mentor', homeRegion: 'marina_mylapore', sampleLineEn: 'Easy on the clutch, thambi — sea breeze hides the engine knock.', i18nKey: 'cast.mani.line1' },
  { id: 'kavya_nair', name: 'Kavya Nair', role: 'Investigative Radio Producer', arc: 'fixer', homeRegion: 'marina_mylapore', sampleLineEn: 'Keep the reel dry, Kai. Broadcast goes live at ten.', i18nKey: 'cast.kavya.line1' },
  { id: 'selvam_rao', name: 'Selvam Rao', role: 'Cinema Distributor & Fixer', arc: 'film_industry', homeRegion: 'central_commerce', sampleLineEn: 'One print lost in T. Nagar costs more than three Ambassadors.', i18nKey: 'cast.selvam.line1' },
  { id: 'revathi_menon', name: 'Revathi Menon', role: 'Stunt Coordinator & Director', arc: 'film_industry', homeRegion: 'central_commerce', sampleLineEn: 'No retakes once the Gemini flyover lights flip amber!', i18nKey: 'cast.revathi.line1' },
  { id: 'dev_karthik', name: 'Dev Karthik', role: 'Station Master Informant', arc: 'fixer', homeRegion: 'egmore_transit', sampleLineEn: 'The 22:15 express leaves Egmore on Platform 3 — catch it on two wheels.', i18nKey: 'cast.dev.line1' },
  { id: 'inspector_doss', name: 'Inspector V. Doss', role: 'Bribe-Taking Customs Officer', arc: 'corrupt_official', homeRegion: 'harbour_george_town', sampleLineEn: 'Every manifest needs a stamp, and stamps cost rupees, machi.', i18nKey: 'cast.doss.line1' },
  { id: 'murugan_boss', name: 'Captain Murugan (Fictional)', role: 'Anchor Iron Cartel Lead', arc: 'harbour_smuggling', homeRegion: 'harbour_george_town', sampleLineEn: 'Two boats before high tide or the harbour stays shut.', i18nKey: 'cast.murugan.line1' },
  { id: 'deepa_sharma', name: 'Deepa Sharma', role: 'Night-Shift Freight Dispatcher', arc: 'fixer', homeRegion: 'anna_nagar_north', sampleLineEn: 'Keep your headlamp low past Tower Park; patrols love tall shadows.', i18nKey: 'cast.deepa.line1' },
  { id: 'victor_das', name: 'Victor Das', role: 'Rival Street Racer', arc: 'rival', homeRegion: 'anna_nagar_north', sampleLineEn: 'You drive like a beach buggy. Meet me at Anna Nagar roundabout.', i18nKey: 'cast.victor.line1' },
  { id: 'rathnavel', name: 'P. Rathnavel (Fictional)', role: 'Corrupt Municipal Contractor', arc: 'corrupt_official', homeRegion: 'guindy_south', sampleLineEn: 'Concrete buys silence across the Adyar river, Sundaram.', i18nKey: 'cast.rathnavel.line1' },
  { id: 'leela_pilot', name: 'Captain Leela', role: 'Charter Biplane Pilot', arc: 'harbour_smuggling', homeRegion: 'guindy_south', sampleLineEn: 'Crosswind off Meenambakkam tonight — climb to eighty and hold steady.', i18nKey: 'cast.leela.line1' },
];

export const CAMPAIGN_CHAPTERS: readonly {
  chapter: 1 | 2 | 3 | 4 | 5 | 6;
  chapterId: string;
  title: string;
  regionId: RegionId;
  unlocksRegionId: RegionId;
}[] = [
  { chapter: 1, chapterId: 'ch1_coastal_break', title: 'Chapter 1: Coastal Break', regionId: 'marina_mylapore', unlocksRegionId: 'central_commerce' },
  { chapter: 2, chapterId: 'ch2_bazaar_lights', title: 'Chapter 2: Bazaar Lights', regionId: 'central_commerce', unlocksRegionId: 'egmore_transit' },
  { chapter: 3, chapterId: 'ch3_iron_junction', title: 'Chapter 3: Iron Junction', regionId: 'egmore_transit', unlocksRegionId: 'harbour_george_town' },
  { chapter: 4, chapterId: 'ch4_harbour_tide', title: 'Chapter 4: Harbour Tide', regionId: 'harbour_george_town', unlocksRegionId: 'anna_nagar_north' },
  { chapter: 5, chapterId: 'ch5_west_avenue', title: 'Chapter 5: West Avenue', regionId: 'anna_nagar_north', unlocksRegionId: 'guindy_south' },
  { chapter: 6, chapterId: 'ch6_dawn_over_madras', title: 'Chapter 6: Dawn Over Madras', regionId: 'guindy_south', unlocksRegionId: 'outer_corridor' },
];

type MissionSeed = {
  id: string;
  chapter: 1 | 2 | 3 | 4 | 5 | 6;
  title: string;
  giverId: string;
  style: MissionStyleTag;
  start: string;
  end: string;
  cutscene: string[];
  objs: Array<[CampaignObjectiveType, string, string, number?]>;
  fail: string[];
  gold: string;
  reward: number;
  respect: number;
  line: string;
  unlock?: RegionId;
};

const SEEDS: readonly MissionSeed[] = [
  // Chapter 1 — Marina Coast & Mylapore (unlocks T. Nagar & Anna Salai)
  { id: 'c1_m01', chapter: 1, title: 'Salt Air & Sparkplugs', giverId: 'mani_anna', style: 'driving', start: 'lm_marina_beach', end: 'lm_marina_lighthouse', cutscene: ['lm_marina_beach', 'lm_marina_lighthouse'], objs: [['GO_TO', 'lm_marina_promenade', 'Pick up ignition coils at Promenade'], ['DELIVER', 'lm_marina_lighthouse', 'Deliver parts to Mani near Lighthouse', 150]], fail: ['Vehicle wrecked', 'Timer expired'], gold: 'Under 90 s with zero collisions', reward: 800, respect: 20, line: 'Start small, thambi — get the Ambassador breathing.' },
  { id: 'c1_m02', chapter: 1, title: 'Mylapore Bell Signal', giverId: 'kavya_nair', style: 'stealth_social', start: 'lm_marina_lighthouse', end: 'lm_kapaleeshwarar', cutscene: ['lm_kapaleeshwarar'], objs: [['BLEND_IN_CROWD', 'lm_kapaleeshwarar', 'Blend into evening crowd near temple plaza'], ['PHOTO_SURVEILLANCE', 'lm_kapaleeshwarar', 'Photograph the courier handover']], fail: ['Spotted by lookout', 'Target fled'], gold: 'Zero alerts during photo window', reward: 1200, respect: 30, line: 'Act like a tourist, Kai — click only on the third bell.' },
  { id: 'c1_m03', chapter: 1, title: 'San Thome Courier', giverId: 'kavya_nair', style: 'on_foot', start: 'lm_kapaleeshwarar', end: 'lm_santhome_basilica', cutscene: ['lm_santhome_basilica'], objs: [['STEALTH', 'lm_santhome_basilica', 'Slip past dockside lookouts on foot'], ['DELIVER', 'lm_santhome_basilica', 'Drop radio cassette behind bell gate']], fail: ['Caught by guards', 'Health depleted'], gold: 'Complete undetected', reward: 1500, respect: 35, line: 'Keep your footsteps lighter than the surf.' },
  { id: 'c1_m04', chapter: 1, title: 'Pavilion Press Run', giverId: 'mani_anna', style: 'driving', start: 'lm_marina_promenade', end: 'lm_chepauk_stadium', cutscene: ['lm_chepauk_stadium'], objs: [['TIMED_MULTI_DELIVERY', 'lm_chepauk_stadium', 'Deliver 3 press bundles around Chepauk', 180], ['GO_TO', 'lm_marina_beach', 'Return van to Marina strip']], fail: ['Missed deadline', 'Van destroyed'], gold: 'Over 45 s remaining', reward: 1800, respect: 40, line: 'Morning paper waits for nobody, machi.' },
  { id: 'c1_m05', chapter: 1, title: 'Midnight Kattumaram', giverId: 'kavya_nair', style: 'set_piece', start: 'lm_besant_nagar_beach', end: 'lm_marina_beach', cutscene: ['lm_besant_nagar_beach', 'lm_marina_lighthouse'], objs: [['SMUGGLE_BY_BOAT', 'lm_besant_nagar_beach', 'Move radio tapes offshore by boat'], ['ESCORT', 'lm_marina_beach', 'Land safely past coastal patrol beams']], fail: ['Boat sunk', 'Spotted by patrol boat'], gold: 'Hull >= 85% on landing', reward: 2500, respect: 55, line: 'Cut the outboard near the reef — drift on the swell.' },
  { id: 'c1_m06', chapter: 1, title: 'Break the Coastline', giverId: 'mani_anna', style: 'set_piece', start: 'lm_marina_lighthouse', end: 'lm_lic_building', cutscene: ['lm_napier_bridge', 'lm_lic_building'], objs: [['RACE_CHECKPOINTS', 'lm_marina_promenade', 'Outrun Wavefront interceptors up the coast'], ['DEFEND_WAVES', 'lm_chepauk_stadium', 'Hold the barricade until Anna Salai opens'], ['GO_TO', 'lm_lic_building', 'Cross into T. Nagar & Anna Salai']], fail: ['Car disabled', 'Busted at checkpoint'], gold: 'Under 3:10 with >= 70% vehicle HP', reward: 4000, respect: 80, line: 'Tonight the Anna Salai barrier lifts — make it count.', unlock: 'central_commerce' },

  // Chapter 2 — T. Nagar & Anna Salai (unlocks Egmore & Central Core)
  { id: 'c2_m01', chapter: 2, title: 'Silk Reel Express', giverId: 'selvam_rao', style: 'driving', start: 'lm_pondy_bazaar', end: 'lm_lic_building', cutscene: ['lm_pondy_bazaar'], objs: [['TIMED_MULTI_DELIVERY', 'lm_pondy_bazaar', 'Deliver 3 cinema tins across Pondy Bazaar', 160], ['GO_TO', 'lm_lic_building', 'Drop final reel at Anna Salai tower']], fail: ['Reels damaged', 'Out of time'], gold: 'Zero bumps on delivery car', reward: 2200, respect: 45, line: 'Handle those tins like wedding gold, Kai.' },
  { id: 'c2_m02', chapter: 2, title: 'Mount Road Tail', giverId: 'kavya_nair', style: 'stealth_social', start: 'lm_lic_building', end: 'lm_gemini_flyover', cutscene: ['lm_gemini_flyover'], objs: [['TAIL_VEHICLE', 'lm_gemini_flyover', 'Tail the brown sedan without getting close'], ['PHOTO_SURVEILLANCE', 'lm_madras_hotel_z0', 'Snap the ledger swap outside the hotel']], fail: ['Too close (alerted)', 'Lost visual contact'], gold: 'Alert meter never exceeds 30%', reward: 2600, respect: 50, line: 'Stay three Ambassadors back — patience wins.' },
  { id: 'c2_m03', chapter: 2, title: 'Spencer’s Backroom', giverId: 'selvam_rao', style: 'on_foot', start: 'lm_spencers_plaza', end: 'lm_pondy_bazaar', cutscene: ['lm_spencers_plaza'], objs: [['STEALTH', 'lm_spencers_plaza', 'Recover forged reel receipts upstairs'], ['GO_TO', 'lm_pondy_bazaar', 'Exit clean to Pondy Bazaar']], fail: ['Security lockdown', 'Knocked out'], gold: 'No shots fired', reward: 2800, respect: 55, line: 'Keep your collar up near the arcade lamps.' },
  { id: 'c2_m04', chapter: 2, title: 'Gemini Stunt Cut', giverId: 'revathi_menon', style: 'driving', start: 'lm_gemini_flyover', end: 'lm_madras_hotel_z0', cutscene: ['lm_gemini_flyover'], objs: [['RACE_CHECKPOINTS', 'lm_gemini_flyover', 'Hit every camera mark across Gemini Flyover', 120], ['GO_TO', 'lm_madras_hotel_z0', 'Park flush under hotel portico']], fail: ['Missed camera mark', 'Car wrecked'], gold: 'All 8 marks hit at >= 60 km/h', reward: 3200, respect: 60, line: 'Roll camera — one clean sweep over the arch!' },
  { id: 'c2_m05', chapter: 2, title: 'Neon Lobby Setup', giverId: 'revathi_menon', style: 'stealth_social', start: 'lm_madras_hotel_z0', end: 'lm_spencers_plaza', cutscene: ['lm_madras_hotel_z0'], objs: [['BLEND_IN_CROWD', 'lm_madras_hotel_z0', 'Mingle with film extras in the lobby'], ['SABOTAGE', 'lm_madras_hotel_z0', 'Swap the projector reel before preview']], fail: ['Blown cover', 'Preview started early'], gold: 'Swap finished in under 75 s', reward: 3600, respect: 65, line: 'Smile like a junior producer and walk fast.' },
  { id: 'c2_m06', chapter: 2, title: 'Bazaar Lights Finale', giverId: 'selvam_rao', style: 'set_piece', start: 'lm_pondy_bazaar', end: 'lm_egmore_station', cutscene: ['lm_lic_building', 'lm_egmore_station'], objs: [['DEFEND_WAVES', 'lm_madras_hotel_z0', 'Protect the master film print from rivals'], ['ESCORT', 'lm_egmore_station', 'Escort Selvam’s van north to Egmore']], fail: ['Master print destroyed', 'Escort abandoned'], gold: 'Van HP >= 80% on arrival', reward: 6000, respect: 100, line: 'Egmore gate is opening — move before dawn.', unlock: 'egmore_transit' },

  // Chapter 3 — Egmore & Central Core (unlocks Parry's Corner & Harbour)
  { id: 'c3_m01', chapter: 3, title: 'Platform Three', giverId: 'dev_karthik', style: 'set_piece', start: 'lm_egmore_station', end: 'lm_chennai_central', cutscene: ['lm_egmore_station', 'lm_chennai_central'], objs: [['CHASE_ON_TRAIN', 'lm_egmore_station', 'Pursue the departing freight coach along track'], ['DELIVER', 'lm_chennai_central', 'Intercept satchel at Central yard']], fail: ['Train escaped', 'Wrecked bike'], gold: 'Catch satchel before 600 m mark', reward: 4200, respect: 70, line: 'Hold throttle beside the embankment — jump clear of sleepers.' },
  { id: 'c3_m02', chapter: 3, title: 'Ripon Ledger', giverId: 'kavya_nair', style: 'stealth_social', start: 'lm_ripon_building', end: 'lm_egmore_station', cutscene: ['lm_ripon_building'], objs: [['STEALTH', 'lm_ripon_building', 'Enter civic wing after watchman shift'], ['PHOTO_SURVEILLANCE', 'lm_ripon_building', 'Photograph the rigged bridge tender']], fail: ['Alarm raised', 'Watchman alerted'], gold: 'Zero alarm triggers', reward: 4500, respect: 75, line: 'Three clicks of the shutter, then back to the lawn.' },
  { id: 'c3_m03', chapter: 3, title: 'Cooum Crossing Run', giverId: 'dev_karthik', style: 'driving', start: 'lm_cooum_bridge_chintadripet', end: 'lm_chennai_central', cutscene: ['lm_cooum_bridge_chintadripet'], objs: [['TIMED_MULTI_DELIVERY', 'lm_cooum_bridge_chintadripet', 'Move signal relays across 4 stops', 175]], fail: ['Timer expired', 'Relays crushed'], gold: 'Finish with >= 50 s left', reward: 4000, respect: 70, line: 'Mind the wet concrete on the river bend.' },
  { id: 'c3_m04', chapter: 3, title: 'Night Watch at Central', giverId: 'dev_karthik', style: 'on_foot', start: 'lm_chennai_central', end: 'lm_ripon_building', cutscene: ['lm_chennai_central'], objs: [['FOLLOW', 'lm_chennai_central', 'Follow the corrupt clerk through concourse'], ['KILL_TARGET', 'lm_cooum_bridge_chintadripet', 'Neutralize the armed tail on the bridge']], fail: ['Clerk spotted you', 'Health zero'], gold: 'Headshot accuracy >= 50%', reward: 4800, respect: 80, line: 'Don’t lose that grey umbrella in the crowd.' },
  { id: 'c3_m05', chapter: 3, title: 'Switchyard Sabotage', giverId: 'kavya_nair', style: 'on_foot', start: 'lm_egmore_station', end: 'lm_cooum_bridge_chintadripet', cutscene: ['lm_egmore_station'], objs: [['SABOTAGE', 'lm_egmore_station', 'Disable 3 rigged signal junction boxes'], ['GO_TO', 'lm_cooum_bridge_chintadripet', 'Slip down Cooum bank before sirens']], fail: ['Junction guard KO’d you', 'Signal alerted'], gold: 'All 3 boxes disabled in 120 s', reward: 5200, respect: 85, line: 'Pull the brass fuse, never touch the live busbar.' },
  { id: 'c3_m06', chapter: 3, title: 'Iron Junction Breakthrough', giverId: 'dev_karthik', style: 'set_piece', start: 'lm_chennai_central', end: 'lm_parrys_corner', cutscene: ['lm_chennai_central', 'lm_parrys_corner'], objs: [['DEFEND_WAVES', 'lm_chennai_central', 'Hold Central forecourt from rival convoy'], ['GO_TO', 'lm_parrys_corner', 'Clear Napier & enter Parry’s Corner']], fail: ['Forecourt overrun', 'Player busted'], gold: 'Zero armour lost in wave 1', reward: 8000, respect: 120, line: 'Parry’s harbour gates are finally ours to cross.', unlock: 'harbour_george_town' },

  // Chapter 4 — Parry's Corner & Harbour (unlocks Anna Nagar & Perambur)
  { id: 'c4_m01', chapter: 4, title: 'Stamp of the Port', giverId: 'inspector_doss', style: 'stealth_social', start: 'lm_parrys_corner', end: 'lm_fort_st_george', cutscene: ['lm_parrys_corner'], objs: [['BLEND_IN_CROWD', 'lm_parrys_corner', 'Wait by the wholesale arcade tea stall'], ['DELIVER', 'lm_fort_st_george', 'Hand stamped envelope to clerk at Fort']], fail: ['Spotted by rival broker', 'Envelope lost'], gold: 'Zero wanted stars', reward: 5500, respect: 85, line: 'Keep it folded inside the newspaper, Sundaram.' },
  { id: 'c4_m02', chapter: 4, title: 'Fort Wall Whisper', giverId: 'inspector_doss', style: 'on_foot', start: 'lm_fort_st_george', end: 'lm_chennai_harbour', cutscene: ['lm_fort_st_george'], objs: [['STEALTH', 'lm_fort_st_george', 'Slip past quay perimeter lamps'], ['PHOTO_SURVEILLANCE', 'lm_chennai_harbour', 'Record crate serial numbers at Berth 1']], fail: ['Floodlight alarm', 'Caught on quay'], gold: 'Never spotted by tower light', reward: 6000, respect: 90, line: 'Those serial numbers buy us the whole shipping lane.' },
  { id: 'c4_m03', chapter: 4, title: 'Parry’s Haul', giverId: 'murugan_boss', style: 'driving', start: 'lm_chennai_harbour', end: 'lm_parrys_corner', cutscene: ['lm_chennai_harbour'], objs: [['ESCORT', 'lm_chennai_harbour', 'Escort timber lorry out of dockyard'], ['GO_TO', 'lm_parrys_corner', 'Drop convoy safely at Parry’s Corner']], fail: ['Lorry disabled', 'Escort fled'], gold: 'Lorry HP >= 85%', reward: 6400, respect: 95, line: 'Rival bikes love the narrow Parry’s turns — stay tight.' },
  { id: 'c4_m04', chapter: 4, title: 'Crane Sabotage', giverId: 'kavya_nair', style: 'on_foot', start: 'lm_chennai_harbour', end: 'lm_fort_st_george', cutscene: ['lm_chennai_harbour'], objs: [['SABOTAGE', 'lm_chennai_harbour', 'Cut power relays on 2 illegal cargo cranes'], ['KILL_TARGET', 'lm_chennai_harbour', 'Stop the cartel radio operator']], fail: ['Caught by dock muscle', 'Operator signalled ship'], gold: 'Under 3 minutes total', reward: 6800, respect: 100, line: 'Kill the breaker first — darkness does the rest.' },
  { id: 'c4_m05', chapter: 4, title: 'High Tide Crossing', giverId: 'murugan_boss', style: 'set_piece', start: 'lm_chennai_harbour', end: 'lm_marina_beach', cutscene: ['lm_chennai_harbour', 'lm_marina_lighthouse'], objs: [['SMUGGLE_BY_BOAT', 'lm_chennai_harbour', 'Pilot manifest skiff past breakwater buoys'], ['GO_TO', 'lm_marina_beach', 'Hand ledger off north of Marina reef']], fail: ['Skiff capsized', 'Intercepted by gunboat'], gold: 'Zero reef collisions', reward: 7500, respect: 110, line: 'Low beam on the lantern — ride straight over the swell.' },
  { id: 'c4_m06', chapter: 4, title: 'Harbour Tide Showdown', giverId: 'inspector_doss', style: 'set_piece', start: 'lm_chennai_harbour', end: 'lm_anna_nagar_tower', cutscene: ['lm_chennai_harbour', 'lm_anna_nagar_tower'], objs: [['KILL_TARGET', 'lm_chennai_harbour', 'Defeat Captain Murugan’s convoy lead'], ['RACE_CHECKPOINTS', 'lm_fort_st_george', 'Shake 3-star heat west past Perambur gate'], ['GO_TO', 'lm_anna_nagar_tower', 'Reach Anna Nagar Tower Park']], fail: ['Busted at port', 'Target escaped'], gold: 'Lose heat under 90 s', reward: 10000, respect: 140, line: 'Perambur crossing opens at midnight — drive north-west.', unlock: 'anna_nagar_north' },

  // Chapter 5 — Anna Nagar & Perambur (unlocks Guindy, Saidapet & Velachery)
  { id: 'c5_m01', chapter: 5, title: 'Tower Park Trial', giverId: 'victor_das', style: 'driving', start: 'lm_anna_nagar_tower', end: 'lm_perambur_works', cutscene: ['lm_anna_nagar_tower'], objs: [['RACE_CHECKPOINTS', 'lm_anna_nagar_tower', 'Beat Victor across the 2nd Avenue grid', 140]], fail: ['Finished second', 'Car flipped'], gold: 'Win by >= 8 seconds', reward: 7500, respect: 110, line: 'Clean tarmac out here — no excuses left, coastal boy.' },
  { id: 'c5_m02', chapter: 5, title: 'Perambur Rail Run', giverId: 'deepa_sharma', style: 'set_piece', start: 'lm_perambur_works', end: 'lm_perambur_crossing', cutscene: ['lm_perambur_works'], objs: [['CHASE_ON_TRAIN', 'lm_perambur_works', 'Pace the night locomotive past carriage works'], ['DELIVER', 'lm_perambur_crossing', 'Catch manifest dropped at crossing gate']], fail: ['Loco pulled away', 'Missed crossing'], gold: 'Stay inside 25 m chase band', reward: 8000, respect: 115, line: 'Hit the throttle when the whistle echoes twice.' },
  { id: 'c5_m03', chapter: 5, title: 'Depot Blueprints', giverId: 'deepa_sharma', style: 'stealth_social', start: 'lm_perambur_works', end: 'lm_anna_nagar_tower', cutscene: ['lm_perambur_works'], objs: [['STEALTH', 'lm_perambur_works', 'Slip into foreman office after bell'], ['PHOTO_SURVEILLANCE', 'lm_perambur_works', 'Photograph bridge demolition memos']], fail: ['Foreman spotted you', 'Timer expired'], gold: 'Undetected exit', reward: 8200, respect: 120, line: 'Five minutes before the relief guard checks the lock.' },
  { id: 'c5_m04', chapter: 5, title: 'Shadow on 2nd Avenue', giverId: 'victor_das', style: 'stealth_social', start: 'lm_anna_nagar_tower', end: 'lm_perambur_crossing', cutscene: ['lm_anna_nagar_tower'], objs: [['TAIL_VEHICLE', 'lm_anna_nagar_tower', 'Tail Rathnavel’s unmarked jeep west'], ['BLEND_IN_CROWD', 'lm_perambur_crossing', 'Blend by the tea shop during gate halt']], fail: ['Jeep lost', 'Alerted escort'], gold: 'Max suspicion <= 25%', reward: 8600, respect: 125, line: 'Easy on the horn — let the crossing red lamp hold him.' },
  { id: 'c5_m05', chapter: 5, title: 'Shed Defense', giverId: 'deepa_sharma', style: 'on_foot', start: 'lm_perambur_works', end: 'lm_anna_nagar_tower', cutscene: ['lm_perambur_works'], objs: [['DEFEND_WAVES', 'lm_perambur_works', 'Hold the repair shed against hired thugs'], ['SABOTAGE', 'lm_perambur_crossing', 'Cut the getaway truck’s axle relay']], fail: ['Shed breached', 'Player KO’d'], gold: 'Complete with >= 75% HP', reward: 9200, respect: 135, line: 'Protect the apprentices — hold the doorway!' },
  { id: 'c5_m06', chapter: 5, title: 'West Avenue Breakout', giverId: 'victor_das', style: 'set_piece', start: 'lm_anna_nagar_tower', end: 'lm_guindy_estate', cutscene: ['lm_anna_nagar_tower', 'lm_guindy_estate'], objs: [['RACE_CHECKPOINTS', 'lm_anna_nagar_tower', 'Sprint south ahead of the police cordon', 180], ['GO_TO', 'lm_guindy_estate', 'Cross Adyar into Guindy Industrial Estate']], fail: ['Cordon busted', 'Time expired'], gold: 'Under 2:20 total time', reward: 12000, respect: 160, line: 'Guindy gate waits — time to finish Rathnavel.', unlock: 'guindy_south' },

  // Chapter 6 — Guindy, Saidapet & Velachery (unlocks OMR & Outer Ring Fringe)
  { id: 'c6_m01', chapter: 6, title: 'Foundry Midnight', giverId: 'rathnavel', style: 'stealth_social', start: 'lm_guindy_estate', end: 'lm_adyar_bus_depot', cutscene: ['lm_guindy_estate'], objs: [['STEALTH', 'lm_guindy_estate', 'Infiltrate the private warehouse yard'], ['SABOTAGE', 'lm_guindy_estate', 'Disable backup generator banks']], fail: ['Floodlights triggered', 'Knocked out'], gold: 'Zero alerts', reward: 9500, respect: 140, line: 'Every crooked deal runs off one diesel generator.' },
  { id: 'c6_m02', chapter: 6, title: 'Adyar Bridge Run', giverId: 'mani_anna', style: 'driving', start: 'lm_adyar_bus_depot', end: 'lm_adyar_bridge', cutscene: ['lm_adyar_bridge'], objs: [['ESCORT', 'lm_adyar_bus_depot', 'Guide Kavya’s radio van across Thiru-Vi-Ka Bridge'], ['TIMED_MULTI_DELIVERY', 'lm_madhya_kailash', 'Broadcast tapes from 3 junction relays', 170]], fail: ['Van wrecked', 'Signal dead'], gold: 'Van HP >= 85%', reward: 10500, respect: 150, line: 'Broadcast goes live city-wide once the third relay clicks.' },
  { id: 'c6_m03', chapter: 6, title: 'Mount Watchtower', giverId: 'kavya_nair', style: 'on_foot', start: 'lm_st_thomas_mount', end: 'lm_guindy_estate', cutscene: ['lm_st_thomas_mount'], objs: [['PHOTO_SURVEILLANCE', 'lm_st_thomas_mount', 'Photograph the final meeting from the hill'], ['KILL_TARGET', 'lm_guindy_estate', 'Neutralize the lookout squad at estate gate']], fail: ['Compromised on ridge', 'Health zero'], gold: 'All 3 photos framed clean', reward: 11000, respect: 160, line: 'From St. Thomas Mount you can see every road in Madras.' },
  { id: 'c6_m04', chapter: 6, title: 'Wings Over Meenambakkam', giverId: 'leela_pilot', style: 'set_piece', start: 'lm_chennai_airport', end: 'lm_marina_lighthouse', cutscene: ['lm_chennai_airport', 'lm_marina_lighthouse'], objs: [['FLY_TO', 'lm_chennai_airport', 'Take off from Meenambakkam runway 07'], ['FLY_TO', 'lm_st_thomas_mount', 'Circle Mount beacon to jam signal'], ['FLY_TO', 'lm_marina_lighthouse', 'Drop tape flare beside Marina Lighthouse']], fail: ['Aircraft crashed', 'Stalled below ceiling'], gold: 'Smooth runway landing & zero damage', reward: 13500, respect: 180, line: 'Full throttle on runway seven — welcome to the sky, Kai!' },
  { id: 'c6_m05', chapter: 6, title: 'Madhya Kailash Ambush', giverId: 'victor_das', style: 'driving', start: 'lm_madhya_kailash', end: 'lm_adyar_bridge', cutscene: ['lm_madhya_kailash'], objs: [['FOLLOW', 'lm_madhya_kailash', 'Chase Rathnavel’s convoy through junction'], ['DEFEND_WAVES', 'lm_adyar_bridge', 'Pin convoy on Adyar approach until police arrive']], fail: ['Convoy escaped', 'Busted'], gold: 'Stop convoy under 180 s', reward: 14500, respect: 200, line: 'No more bribes, no more closed bridges.' },
  { id: 'c6_m06', chapter: 6, title: 'Dawn Over Madras', giverId: 'kavya_nair', style: 'set_piece', start: 'lm_guindy_estate', end: 'lm_marina_beach', cutscene: ['lm_guindy_estate', 'lm_st_thomas_mount', 'lm_marina_beach'], objs: [['KILL_TARGET', 'lm_guindy_estate', 'Confront P. Rathnavel at the foundry courtyard'], ['FLY_TO', 'lm_marina_beach', 'Fly finale run from Mount to Marina Beach'], ['GO_TO', 'lm_marina_beach', 'Meet Mani & Kavya at sunrise']], fail: ['Player KO’d', 'Aircraft lost'], gold: 'Complete finale in under 6 minutes', reward: 25000, respect: 300, line: 'Sun’s up over the Bay of Bengal. The whole city is open.', unlock: 'outer_corridor' },
];

export const CHENNAI_CAMPAIGN_1987: readonly CampaignMission[] = SEEDS.map((s) => {
  const chMeta = CAMPAIGN_CHAPTERS[s.chapter - 1];
  const objectives: CampaignObjective[] = s.objs.map(([type, landmarkId, labelEn, timerSec], idx) => ({
    type,
    landmarkId,
    labelEn,
    i18nKey: `mission.${s.id}.obj${idx + 1}`,
    ...(timerSec ? { timerSec } : {}),
  }));
  return {
    id: s.id,
    chapter: s.chapter,
    chapterId: chMeta.chapterId,
    regionId: chMeta.regionId,
    title: s.title,
    giverId: s.giverId,
    style: s.style,
    startLandmarkId: s.start,
    endLandmarkId: s.end,
    cutsceneTargets: s.cutscene,
    objectives,
    checkpoints: [s.start, ...s.objs.map((o) => o[1])],
    failReasons: s.fail,
    goldCriteria: s.gold,
    rewardInr: s.reward,
    respectBonus: s.respect,
    ...(s.unlock ? { unlocksRegionId: s.unlock } : {}),
    openingLineEn: s.line,
    dialogueI18nKey: `mission.${s.id}.open`,
  };
});

export function getCampaignMissionsByChapter(chapter: 1 | 2 | 3 | 4 | 5 | 6): CampaignMission[] {
  return CHENNAI_CAMPAIGN_1987.filter((m) => m.chapter === chapter);
}

export function getCutsceneLandmarksForMission(mission: CampaignMission): ChennaiLandmarkSpec[] {
  return mission.cutsceneTargets
    .map((id) => LANDMARK_BY_ID[id])
    .filter((lm): lm is ChennaiLandmarkSpec => Boolean(lm));
}
