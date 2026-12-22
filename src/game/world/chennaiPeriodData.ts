/**
 * chennaiPeriodData.ts — Official Greater Chennai Corporation (GCC), CMDA & TNCDBR 2019 (2026 Norms)
 * Reference Dataset + Period Toggle (`1987` Madras default vs `2026` Modern Chennai).
 *
 * Keeps the default 1987 Madras setting historically authentic:
 *  - 1987: suburban rail only (no Metro, no MRTS), LIC Building (54 m) skyline cap,
 *          TNCDBR-proportioned G+2 to G+4 buildings, no modern glass IT towers.
 *  - 2026: Chennai Metro Phase 1 operational + Phase 2 under construction, MRTS active,
 *          all documented 104–172 m towers & under-construction high-rises, full ORR/Bypass/OMR widths.
 */

export type ChennaiPeriod = '1987' | '2026';

export const DEFAULT_CHENNAI_PERIOD: ChennaiPeriod = '1987';

/** Official GCC Municipal Road Inventory (December 2026 reference PDF §1.1). */
export const GCC_ROAD_INVENTORY = {
  totalMunicipalRoads: 36_466,
  busRouteRoads: 488,
  busRouteLengthKm: 418.56,
  interiorRoads: 35_978,
  interiorLengthKm: 5_653.89,
  totalLengthKm: 6_072.45,
  baseline: {
    busRouteRoads: 471,
    busRouteLengthKm: 387,
    interiorRoads: 34_640,
    interiorLengthKm: 5_270.33,
    cementConcreteKm: 1_273.88,
    widenedFootpathBrrCount: 107,
    widenedFootpathKm: 170,
    busSheltersTotal: 1_416,
    busSheltersScheme: 779,
    busSheltersBot: 637,
    trafficIslands: 128,
    centerMedians: 173,
  },
  upgrade2026: {
    plannedKm: 360,
    budgetCrore: 300,
    phase1DprKm: 160,
    phase1BrrCount: 66,
    phase1BrrKm: 45.13,
    phase1InteriorCount: 714,
    phase1InteriorKm: 114.87,
    phase1BudgetCrore: 150,
    oct2026ApprovedCrore: 138.11,
    oct2026Works: 680,
    oct2026ApproxKm: 148,
    breakdown: { tar: 595, concrete: 58, interlocking: 25, airportEntrance: 2 },
  },
} as const;

export interface MajorCorridorSpec {
  readonly id: string;
  readonly name: string;
  readonly classification: string;
  readonly route: string;
  readonly lengthKm: number | null;
  readonly widthMeters: number;
  readonly lanes: number;
  readonly existedIn1987: boolean;
  /** Real lat/lon polyline waypoints tracing the corridor through Greater Chennai. */
  readonly waypoints: readonly [number, number][];
}

/** Structural skeleton of Chennai arterials, radials, bypass & ORR (PDF §1.2). */
export const CHENNAI_MAJOR_CORRIDORS: readonly MajorCorridorSpec[] = [
  {
    id: 'gwt_nh4',
    name: 'Grand Western Trunk Road (Poonamallee High Rd / NH-4)',
    classification: 'Arterial / NH-4',
    route: 'Muthuswamy Bridge to Maduravoyal Junction',
    lengthKm: 13.8,
    widthMeters: 28,
    lanes: 6,
    existedIn1987: true,
    waypoints: [
      [13.0846, 80.2812],
      [13.0823, 80.2735],
      [13.0772, 80.2580],
      [13.0777, 80.2360],
      [13.0752, 80.2140],
      [13.0685, 80.1940],
      [13.0628, 80.1680],
    ],
  },
  {
    id: 'anna_salai_nh45',
    name: 'Anna Salai (Mount Road / NH-45)',
    classification: 'Arterial / NH-45',
    route: 'Fort St. George to Kathipara Junction',
    lengthKm: 12.2,
    widthMeters: 30,
    lanes: 6,
    existedIn1987: true,
    waypoints: [
      [13.0796, 80.2875],
      [13.0688, 80.2720],
      [13.0604, 80.2640],
      [13.0520, 80.2555],
      [13.0385, 80.2460],
      [13.0250, 80.2345],
      [13.0140, 80.2208],
      [13.0067, 80.2016],
    ],
  },
  {
    id: 'gst_nh45',
    name: 'Grand Southern Trunk (GST) Road (NH-45)',
    classification: 'National Highway / NH-45',
    route: 'Kathipara via Pallavaram, Tambaram & Vandalur southwards',
    lengthKm: 24.5,
    widthMeters: 34,
    lanes: 8,
    existedIn1987: true,
    waypoints: [
      [13.0067, 80.2016],
      [12.9900, 80.1790],
      [12.9675, 80.1490],
      [12.9249, 80.1180],
      [12.8913, 80.0815],
    ],
  },
  {
    id: 'gnt_nh5',
    name: 'Grand Northern Trunk (GNT) Road (NH-5)',
    classification: 'Arterial / NH-5',
    route: 'Dr. MGR Chennai Central to Madhavaram MMBT & northwards',
    lengthKm: 10.7,
    widthMeters: 26,
    lanes: 6,
    existedIn1987: true,
    waypoints: [
      [13.0830, 80.2754],
      [13.1010, 80.2660],
      [13.1240, 80.2490],
      [13.1480, 80.2310],
      [13.1750, 80.2140],
    ],
  },
  {
    id: 'omr_it_expressway',
    name: 'Rajiv Gandhi Salai (OMR / IT Expressway)',
    classification: 'Radial IT Corridor',
    route: 'Madhya Kailash to Mahabalipuram (6-lane divided)',
    lengthKm: 45.0,
    widthMeters: 36,
    lanes: 6,
    existedIn1987: false,
    waypoints: [
      [13.0060, 80.2485],
      [12.9890, 80.2470],
      [12.9670, 80.2462],
      [12.9480, 80.2440],
      [12.9120, 80.2285],
      [12.8720, 80.2260],
      [12.8280, 80.2190],
    ],
  },
  {
    id: 'ecr_coastal',
    name: 'East Coast Road (ECR)',
    classification: 'Coastal Radial Road',
    route: 'Thiruvanmiyur along Bay of Bengal coast southwards',
    lengthKm: 18.0,
    widthMeters: 24,
    lanes: 4,
    existedIn1987: true,
    waypoints: [
      [12.9830, 80.2600],
      [12.9620, 80.2580],
      [12.9300, 80.2545],
      [12.8980, 80.2510],
      [12.8600, 80.2450],
    ],
  },
  {
    id: 'mount_poonamallee_sh55',
    name: 'Mount–Poonamallee Road (SH-55)',
    classification: 'State Highway / Arterial',
    route: 'Kathipara Junction to Poonamallee / Avadi',
    lengthKm: 13.5,
    widthMeters: 22,
    lanes: 4,
    existedIn1987: true,
    waypoints: [
      [13.0067, 80.2016],
      [13.0125, 80.1840],
      [13.0250, 80.1650],
      [13.0355, 80.1450],
      [13.0470, 80.1180],
    ],
  },
  {
    id: 'pallavaram_thoraipakkam',
    name: 'Pallavaram–Thoraipakkam Radial Road',
    classification: 'Radial Connector',
    route: 'GST Road (Pallavaram) to OMR (Thoraipakkam)',
    lengthKm: 11.2,
    widthMeters: 61, // 200 ft planned corridor (PDF §1.2)
    lanes: 6,
    existedIn1987: false,
    waypoints: [
      [12.9675, 80.1490],
      [12.9600, 80.1810],
      [12.9520, 80.2120],
      [12.9480, 80.2440],
    ],
  },
  {
    id: 'chennai_bypass',
    name: 'Chennai Bypass Road',
    classification: 'Orbital Bypass',
    route: 'Perungalathur (Irumbuliyur) to Puzhal (6-lane divided)',
    lengthKm: 32.0,
    widthMeters: 42,
    lanes: 6,
    existedIn1987: false,
    waypoints: [
      [12.9050, 80.0950],
      [12.9520, 80.1200],
      [13.0040, 80.1320],
      [13.0580, 80.1580],
      [13.1050, 80.1720],
      [13.1580, 80.1940],
    ],
  },
  {
    id: 'chennai_orr',
    name: 'Chennai Outer Ring Road (ORR)',
    classification: 'Orbital Ring Road',
    route: 'Vandalur – Nazarethpettai – Nemilichery – Nallur – Minjur',
    lengthKm: 62.3,
    widthMeters: 122, // 400 ft ROW (PDF §1.2)
    lanes: 6,
    existedIn1987: false,
    waypoints: [
      [12.8913, 80.0815],
      [12.9600, 80.0700],
      [13.0470, 80.0750],
      [13.1280, 80.0820],
      [13.1950, 80.1420],
      [13.2420, 80.2480],
    ],
  },
  {
    id: 'cth_nh205',
    name: 'Chennai–Thiruvallur High (CTH) Road (NH-205)',
    classification: 'Radial Highway / NH-205',
    route: 'Padi / Ambattur towards Thiruvallur',
    lengthKm: 16.0,
    widthMeters: 28,
    lanes: 6,
    existedIn1987: true,
    waypoints: [
      [13.0950, 80.1910],
      [13.1110, 80.1580],
      [13.1180, 80.1160],
      [13.1240, 80.0750],
    ],
  },
  {
    id: 'kamarajar_salai',
    name: 'Kamarajar Salai (Marina Beach Rd)',
    classification: 'Urban Radial',
    route: 'Napier Bridge to Santhome / Foreshore Estate',
    lengthKm: 5.2,
    widthMeters: 24,
    lanes: 4,
    existedIn1987: true,
    waypoints: [
      [13.0735, 80.2870],
      [13.0580, 80.2842],
      [13.0499, 80.2824],
      [13.0324, 80.2786],
      [13.0210, 80.2768],
    ],
  },
  {
    id: 'nsk_salai',
    name: 'NSK Salai (Arcot Road)',
    classification: 'Urban Radial',
    route: 'Kodambakkam via Vadapalani to Porur',
    lengthKm: 8.5,
    widthMeters: 20,
    lanes: 4,
    existedIn1987: true,
    waypoints: [
      [13.0510, 80.2330],
      [13.0500, 80.2120],
      [13.0420, 80.1860],
      [13.0365, 80.1560],
    ],
  },
  {
    id: 'thiruvottiyur_high',
    name: 'Thiruvottiyur High Road',
    classification: 'Urban Radial',
    route: 'Mint / Washermanpet northwards to Thiruvottiyur',
    lengthKm: 9.8,
    widthMeters: 18,
    lanes: 4,
    existedIn1987: true,
    waypoints: [
      [13.1050, 80.2900],
      [13.1240, 80.2960],
      [13.1480, 80.3010],
      [13.1680, 80.3040],
    ],
  },
] as const;

export interface TncdbrEnvelope {
  readonly abuttingRoadWidthM: number;
  readonly frontSetbackM: number;
  readonly maxHeightM: number;
  readonly maxFloors: number;
  readonly fsi: number;
  readonly highRiseAllowed: boolean;
  readonly specialUse: 'none' | 'cinema_hall' | 'community_hall' | 'mall_or_star_hotel';
}

/**
 * Exact TNCDBR 2019 (with 2026 norms) road-width → height / setback / FSI rule engine (PDF §1.3).
 * In `1987` mode, enforces the LIC Building historical skyline ceiling (54 m / 15 floors)
 * and keeps typical urban blocks within G+2 to G+4.
 */
export function computeTncdbrEnvelope(
  roadWidthMeters: number,
  period: ChennaiPeriod = DEFAULT_CHENNAI_PERIOD
): TncdbrEnvelope {
  const w = Math.max(4, roadWidthMeters);
  const fsi = w >= 18 ? 3.25 : w >= 15 ? 2.5 : w >= 12 ? 2.0 : 1.5;
  const specialUse: TncdbrEnvelope['specialUse'] =
    w >= 18
      ? 'mall_or_star_hotel'
      : w >= 15
        ? 'community_hall'
        : w >= 12
          ? 'cinema_hall'
          : 'none';

  let frontSetbackM = 1.5;
  let maxHeightM = 12;
  let maxFloors = 3;
  let highRiseAllowed = false;

  if (w < 9) {
    frontSetbackM = 1.5;
    maxHeightM = 12;
    maxFloors = 3; // G+2 or Stilt+3
  } else if (w < 12) {
    frontSetbackM = 3.0;
    maxHeightM = 12;
    maxFloors = 3;
  } else if (w < 18) {
    frontSetbackM = 3.0;
    maxHeightM = period === '2026' ? 19.5 : 15; // 2026 non-high-rise ceiling raised to 19.5 m
    maxFloors = period === '2026' ? 5 : 4;
  } else if (w <= 30.5) {
    frontSetbackM = 4.5;
    highRiseAllowed = period === '2026';
    maxHeightM = period === '2026' ? 60 : 19.5;
    maxFloors = period === '2026' ? 18 : 6;
  } else {
    frontSetbackM = 6.0;
    highRiseAllowed = period === '2026';
    maxHeightM = period === '2026' ? 172 : 54; // 1987 cap = LIC Building (54 m, 15 floors)
    maxFloors = period === '2026' ? 47 : 15;
  }

  return {
    abuttingRoadWidthM: w,
    frontSetbackM,
    maxHeightM,
    maxFloors,
    fsi,
    highRiseAllowed,
    specialUse,
  };
}

/** High-rise all-round setback formula (PDF §1.3): 7 m up to 30 m, +1 m per 6 m above, capped at 20 m. */
export function computeHighRiseAllRoundSetbackM(heightM: number): number {
  if (heightM <= 30) return 7;
  return Math.min(20, 7 + Math.ceil((heightM - 30) / 6));
}

export interface DocumentedTallBuilding {
  readonly id: string;
  readonly name: string;
  readonly locality: string;
  readonly lat: number;
  readonly lon: number;
  readonly heightM: number;
  readonly floors: number;
  readonly use: 'Residential' | 'Office' | 'Hotel';
  readonly year: string;
  readonly status: 'heritage' | 'completed' | 'under_construction';
  readonly existedIn1987: boolean;
  readonly footprintWM: number;
  readonly footprintDM: number;
}

/** Complete documented Chennai tall-building & landmark registry (PDF §4 & §5). */
export const CHENNAI_TALL_BUILDINGS: readonly DocumentedTallBuilding[] = [
  // Period-appropriate 1959 heritage skyline cap (ALWAYS rendered in both 1987 and 2026!)
  {
    id: 'lic_building',
    name: 'LIC Building',
    locality: 'Anna Salai',
    lat: 13.06428,
    lon: 80.26607,
    heightM: 54,
    floors: 15,
    use: 'Office',
    year: '1959',
    status: 'heritage',
    existedIn1987: true,
    footprintWM: 48,
    footprintDM: 22,
  },
  // Earlier post-1987 completed landmarks (2026 mode only)
  {
    id: 'hyatt_regency',
    name: 'Hyatt Regency Chennai',
    locality: 'Anna Salai, Teynampet',
    lat: 13.0427,
    lon: 80.2490,
    heightM: 71,
    floors: 18,
    use: 'Hotel',
    year: '2011',
    status: 'completed',
    existedIn1987: false,
    footprintWM: 44,
    footprintDM: 32,
  },
  {
    id: 'arihant_majestic',
    name: 'Arihant Majestic Towers',
    locality: 'Koyambedu',
    lat: 13.0694,
    lon: 80.2055,
    heightM: 63.24,
    floors: 17,
    use: 'Residential',
    year: '2003',
    status: 'completed',
    existedIn1987: false,
    footprintWM: 36,
    footprintDM: 30,
  },
  // Documented Completed 2020s Towers (PDF §4, 2026 mode only)
  { id: 'highliving_h', name: 'Highliving District Tower-H (SPR City)', locality: 'Perambur', lat: 13.1060, lon: 80.2470, heightM: 172, floors: 46, use: 'Residential', year: '2020-2022', status: 'completed', existedIn1987: false, footprintWM: 32, footprintDM: 28 },
  { id: 'anchorage_egattur', name: 'Anchorage, House of Hiranandani', locality: 'Egattur', lat: 12.8280, lon: 80.2280, heightM: 161, floors: 45, use: 'Residential', year: '2019', status: 'completed', existedIn1987: false, footprintWM: 30, footprintDM: 28 },
  { id: 'highliving_a', name: 'Highliving District Tower-A (SPR City)', locality: 'Perambur', lat: 13.1068, lon: 80.2452, heightM: 144, floors: 38, use: 'Residential', year: '2020', status: 'completed', existedIn1987: false, footprintWM: 28, footprintDM: 26 },
  { id: 'highliving_b', name: 'Highliving District Tower-B (SPR City)', locality: 'Perambur', lat: 13.1052, lon: 80.2452, heightM: 144, floors: 38, use: 'Residential', year: '2020', status: 'completed', existedIn1987: false, footprintWM: 28, footprintDM: 26 },
  { id: 'appasamy_altezza', name: 'Appasamy Altezza Tower 1', locality: 'Perungudi', lat: 12.9615, lon: 80.2435, heightM: 138, floors: 40, use: 'Residential', year: '2024', status: 'completed', existedIn1987: false, footprintWM: 30, footprintDM: 26 },
  { id: 'bayview_egattur', name: 'Bayview, House of Hiranandani', locality: 'Egattur', lat: 12.8300, lon: 80.2300, heightM: 134, floors: 40, use: 'Residential', year: '2015', status: 'completed', existedIn1987: false, footprintWM: 28, footprintDM: 26 },
  { id: 'amalfi_egattur', name: 'Amalfi, House of Hiranandani', locality: 'Egattur', lat: 12.8260, lon: 80.2305, heightM: 130, floors: 36, use: 'Residential', year: '2015', status: 'completed', existedIn1987: false, footprintWM: 26, footprintDM: 24 },
  { id: 'tiana_egattur', name: 'Tiana, House of Hiranandani', locality: 'Egattur', lat: 12.8255, lon: 80.2265, heightM: 130, floors: 34, use: 'Residential', year: '2019', status: 'completed', existedIn1987: false, footprintWM: 26, footprintDM: 24 },
  { id: 'tcs_signature', name: 'TCS Signature Tower', locality: 'Siruseri', lat: 12.8240, lon: 80.2190, heightM: 130, floors: 28, use: 'Office', year: '2015', status: 'completed', existedIn1987: false, footprintWM: 42, footprintDM: 28 },
  { id: 'hiranandani_upscale', name: 'Hiranandani Upscale Tower 1', locality: 'Egattur / OMR', lat: 12.8315, lon: 80.2275, heightM: 123, floors: 36, use: 'Residential', year: '2012', status: 'completed', existedIn1987: false, footprintWM: 28, footprintDM: 26 },
  { id: 'crown_res_11', name: 'Crown Residencies Tower 11', locality: 'Koyambedu', lat: 13.0710, lon: 80.1995, heightM: 108, floors: 29, use: 'Residential', year: '2024', status: 'completed', existedIn1987: false, footprintWM: 26, footprintDM: 24 },
  { id: 'crown_res_12', name: 'Crown Residencies Tower 12', locality: 'Koyambedu', lat: 13.0724, lon: 80.2008, heightM: 108, floors: 29, use: 'Residential', year: '2024', status: 'completed', existedIn1987: false, footprintWM: 26, footprintDM: 24 },
  { id: 'tvh_ouranya_bay', name: 'TVH Ouranya Bay', locality: 'Padur', lat: 12.8040, lon: 80.2225, heightM: 108, floors: 30, use: 'Residential', year: '2011-2016', status: 'completed', existedIn1987: false, footprintWM: 30, footprintDM: 24 },
  { id: 'palace_windsor', name: 'Windsor, Palace Gardens', locality: 'Oragadam', lat: 12.8410, lon: 79.9610, heightM: 106, floors: 28, use: 'Residential', year: '2017', status: 'completed', existedIn1987: false, footprintWM: 26, footprintDM: 22 },
  { id: 'palace_wilton', name: 'Wilton, Palace Gardens', locality: 'Oragadam', lat: 12.8425, lon: 79.9625, heightM: 106, floors: 28, use: 'Residential', year: '2017', status: 'completed', existedIn1987: false, footprintWM: 26, footprintDM: 22 },
  { id: 'palace_belvoir', name: 'Belvoir, Palace Gardens', locality: 'Oragadam', lat: 12.8410, lon: 79.9640, heightM: 106, floors: 28, use: 'Residential', year: '2017', status: 'completed', existedIn1987: false, footprintWM: 26, footprintDM: 22 },
  { id: 'palace_belchamp', name: 'Belchamp, Palace Gardens', locality: 'Oragadam', lat: 12.8435, lon: 79.9605, heightM: 106, floors: 28, use: 'Residential', year: '2017', status: 'completed', existedIn1987: false, footprintWM: 26, footprintDM: 22 },
  { id: 'emami_tejomaya_1', name: 'Emami Tejomaya Tower 1', locality: 'Egattur', lat: 12.8330, lon: 80.2295, heightM: 105, floors: 27, use: 'Residential', year: '2017', status: 'completed', existedIn1987: false, footprintWM: 26, footprintDM: 24 },
  { id: 'emami_tejomaya_2', name: 'Emami Tejomaya Tower 2', locality: 'Egattur', lat: 12.8342, lon: 80.2295, heightM: 105, floors: 27, use: 'Residential', year: '2017', status: 'completed', existedIn1987: false, footprintWM: 26, footprintDM: 24 },
  { id: 'birchwood_egattur', name: 'Birchwood, House of Hiranandani', locality: 'Egattur', lat: 12.8270, lon: 80.2245, heightM: 104, floors: 29, use: 'Residential', year: '2010-2011', status: 'completed', existedIn1987: false, footprintWM: 26, footprintDM: 24 },
  // Under-Construction High-Rises as of December 2026 (PDF §5, 2026 mode only)
  { id: 'casagrand_mercury_2', name: 'Casagrand Mercury — Galaxy 2', locality: 'Perambur', lat: 13.1110, lon: 80.2440, heightM: 162, floors: 43, use: 'Residential', year: '2026', status: 'under_construction', existedIn1987: false, footprintWM: 30, footprintDM: 28 },
  { id: 'spr_binny_sky', name: 'SPR Binny Sky', locality: 'Perambur', lat: 13.1030, lon: 80.2475, heightM: 161, floors: 45, use: 'Residential', year: '2026', status: 'under_construction', existedIn1987: false, footprintWM: 30, footprintDM: 26 },
  { id: 'highliving_c', name: 'Highliving District Tower-C (Phase 2)', locality: 'Perambur', lat: 13.1045, lon: 80.2435, heightM: 161, floors: 45, use: 'Residential', year: '2026', status: 'under_construction', existedIn1987: false, footprintWM: 28, footprintDM: 26 },
  { id: 'brigade_altius', name: 'Brigade Altius (3 Towers)', locality: 'Sholinganallur', lat: 12.9005, lon: 80.2275, heightM: 155, floors: 43, use: 'Residential', year: '2026', status: 'under_construction', existedIn1987: false, footprintWM: 34, footprintDM: 26 },
  // Additional documented 2026 skyline towers across zones Z0/Z2/Z4/Z6/Z7
  { id: 'bollineni_zion', name: 'Bollineni Zion', locality: 'Semmanchery (Z6)', lat: 12.8685, lon: 80.2265, heightM: 108, floors: 32, use: 'Residential', year: '2026', status: 'completed', existedIn1987: false, footprintWM: 32, footprintDM: 26 },
  { id: 'casagrand_aquagrove', name: 'Casagrand Aquagrove', locality: 'Surapet (Z7)', lat: 13.1490, lon: 80.1750, heightM: 108, floors: 30, use: 'Residential', year: '2026', status: 'completed', existedIn1987: false, footprintWM: 30, footprintDM: 26 },
  { id: 'ampa_hilife_taj', name: 'Ampa HILIFE Taj', locality: 'Aminjikarai (Z4)', lat: 13.0730, lon: 80.2205, heightM: 101, floors: 28, use: 'Residential', year: '2026', status: 'completed', existedIn1987: false, footprintWM: 30, footprintDM: 26 },
  { id: 'brigade_icon', name: 'Brigade Icon', locality: 'Anna Salai (Z0)', lat: 13.0585, lon: 80.2588, heightM: 88, floors: 26, use: 'Office', year: '2026', status: 'under_construction', existedIn1987: false, footprintWM: 32, footprintDM: 24 },
  { id: 'radiance_eternity', name: 'Radiance Eternity', locality: 'Thoraipakkam (Z6)', lat: 12.9485, lon: 80.2448, heightM: 78.5, floors: 24, use: 'Residential', year: '2026', status: 'completed', existedIn1987: false, footprintWM: 28, footprintDM: 24 },
  { id: 'prestige_palm_courts', name: 'Prestige Palm Courts', locality: 'Madhavaram (Z7)', lat: 13.1482, lon: 80.2312, heightM: 76, floors: 22, use: 'Residential', year: '2026', status: 'completed', existedIn1987: false, footprintWM: 30, footprintDM: 24 },
  { id: 'casagrand_massimo', name: 'Casagrand Massimo', locality: 'Kundrathur (Z7)', lat: 13.0040, lon: 80.1090, heightM: 72.45, floors: 21, use: 'Residential', year: '2026', status: 'completed', existedIn1987: false, footprintWM: 28, footprintDM: 24 },
  { id: 'asv_alwarpet', name: 'ASV Alwarpet', locality: 'Alwarpet (Z2)', lat: 13.0332, lon: 80.2535, heightM: 80, floors: 22, use: 'Residential', year: '2026', status: 'completed', existedIn1987: false, footprintWM: 26, footprintDM: 22 },
  { id: 'asta_rk_salai', name: 'Asta RK Salai', locality: 'RK Salai (Z2)', lat: 13.0442, lon: 80.2640, heightM: 91.95, floors: 26, use: 'Residential', year: '2026', status: 'completed', existedIn1987: false, footprintWM: 28, footprintDM: 22 },
] as const;

export function getTallBuildingsForPeriod(period: ChennaiPeriod): readonly DocumentedTallBuilding[] {
  if (period === '1987') {
    return CHENNAI_TALL_BUILDINGS.filter((b) => b.existedIn1987);
  }
  return CHENNAI_TALL_BUILDINGS;
}

export function getMajorCorridorsForPeriod(period: ChennaiPeriod): readonly MajorCorridorSpec[] {
  if (period === '1987') {
    return CHENNAI_MAJOR_CORRIDORS.filter((c) => c.existedIn1987);
  }
  return CHENNAI_MAJOR_CORRIDORS;
}

/** Computes the exact OSM-vs-GCC municipal road inventory gap and recommended layout width. */
export function computeGccRoadGapStats(osmRoadCount: number): {
  gccTotal: number;
  osmRoadCount: number;
  missingInteriorStreets: number;
  recommendedLayoutWidthM: (segmentLengthM: number) => number;
} {
  return {
    gccTotal: GCC_ROAD_INVENTORY.totalMunicipalRoads,
    osmRoadCount,
    missingInteriorStreets: Math.max(0, GCC_ROAD_INVENTORY.totalMunicipalRoads - osmRoadCount),
    recommendedLayoutWidthM: (segmentLengthM: number) =>
      segmentLengthM <= 120 ? 7.2 : segmentLengthM <= 240 ? 10.0 : 12.0,
  };
}
