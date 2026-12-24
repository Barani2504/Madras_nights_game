import type { ChennaiZoneId, ZoneTreeType } from './chennaiRegions';
import { worldToLatLon } from './worldCoords';

/**
 * gccZones.ts — Official Greater Chennai Corporation (GCC) 15-Zone / 200-Ward Partitioning
 *
 * Status verified (Phase 3):
 *  - Active operational structure: 15 Zones (I–XV) & 200 Wards.
 *  - Proposed 20-zone plan: announced by TN Government, NOT yet operational as of 2026.
 *  - Boundaries & ward centroids live in swappable data file `public/geo/gcc_zones_15.json`
 *    (DataMeet CC-BY-4.0 + OSM r1766358 ODbL). Swap via `setActiveGccZoneDataset()` or
 *    `loadGccZoneDataset('./geo/gcc_zones_20.json')` without modifying code.
 *  - Land outside GCC bounds or inside St. Thomas Mount Cantonment maps to Fringe (`id: 0`).
 */

export interface GccWardEntry {
  readonly ward: number;
  readonly lat: number;
  readonly lon: number;
  readonly densityWeight: number;
}

export interface GccEnclaveEntry {
  readonly name: string;
  readonly ward: number;
  readonly lat: number;
  readonly lon: number;
  readonly densityWeight: number;
}

export interface GccZoneBoundaryEntry {
  readonly id: number; // 1..15 (or 1..20 when swapped)
  readonly roman: string;
  readonly key: string;
  readonly name: string;
  readonly legacyZoneId: ChennaiZoneId;
  readonly wardCount: number;
  readonly wardRange: readonly [min: number, max: number];
  readonly centroid: { readonly lat: number; readonly lon: number };
  readonly boundsLatLon: {
    readonly minLat: number;
    readonly maxLat: number;
    readonly minLon: number;
    readonly maxLon: number;
  };
  readonly wards: readonly GccWardEntry[];
}

export interface GccZoneDataset {
  readonly schemaVersion: number;
  readonly planStatus: string;
  readonly proposed20ZonePlan: string;
  readonly proposed20ZoneNotes: string;
  readonly source: string;
  readonly boundaryFile: string;
  readonly boundaryBboxLatLon: {
    readonly minLat: number;
    readonly maxLat: number;
    readonly minLon: number;
    readonly maxLon: number;
  };
  readonly zoneCount: number;
  readonly wardCount: number;
  readonly enclaves: readonly GccEnclaveEntry[];
  readonly zones: readonly GccZoneBoundaryEntry[];
}

export type StreetPatternKind =
  | 'organic_grid_bazaar'
  | 'planned_rectilinear_grid'
  | 'radial_arterial'
  | 'coastal_linear'
  | 'industrial_spine'
  | 'suburban_irregular';

export interface GccZoneProfile {
  readonly key: string;
  readonly officialName: string;
  readonly roman: string;
  readonly legacyZoneId: ChennaiZoneId;
  readonly streetPattern: StreetPatternKind;
  readonly plotSizeM: readonly [minWidthM: number, maxWidthM: number, minDepthM: number, maxDepthM: number];
  readonly buildingTypes: readonly string[];
  readonly typicalFloors: readonly [min: number, max: number];
  readonly landUseMix: string;
  readonly vegetation: readonly ZoneTreeType[];
  readonly landmarks: readonly string[];
  readonly source: string;
}

export interface GccNeighbourhoodSpec {
  readonly name: string;
  readonly tamilName: string;
  readonly zoneKey: string;
  readonly lat: number;
  readonly lon: number;
}

export interface GccZoneMatch {
  readonly id: number; // 0 for Fringe
  readonly key: string;
  readonly name: string;
  readonly roman: string;
  readonly isFringe: boolean;
  readonly enclaveName: string | null;
  readonly ward: number | null;
  readonly neighbourhood: string;
  readonly neighbourhoodTamil: string;
  readonly legacyZoneId: ChennaiZoneId;
  readonly profile: GccZoneProfile | null;
}

/**
 * Morphology profiles for all 15 official GCC zones.
 * All physical plot sizes & floor ranges are labelled ESTIMATE pending parcel-level GIS data.
 */
export const GCC_ZONE_PROFILES: Readonly<Record<string, GccZoneProfile>> = {
  thiruvottiyur: {
    key: 'thiruvottiyur',
    officialName: 'Thiruvottiyur',
    roman: 'I',
    legacyZoneId: 7,
    streetPattern: 'coastal_linear',
    plotSizeM: [7, 12, 12, 20],
    buildingTypes: ['madras_terrace_house', 'warehouse_godown', 'shophouse_george_town'],
    typicalFloors: [1, 3],
    landUseMix: 'Coastal residential, fisheries, port logistics, industrial',
    vegetation: ['coconut_palm', 'neem'],
    landmarks: ['Thyagarajaswamy Temple', 'Thiruvottiyur High Road'],
    source: 'ESTIMATE: GCC Zone I coastal/industrial character (DataMeet CC-BY-4.0)',
  },
  manali: {
    key: 'manali',
    officialName: 'Manali',
    roman: 'II',
    legacyZoneId: 7,
    streetPattern: 'industrial_spine',
    plotSizeM: [10, 24, 16, 32],
    buildingTypes: ['warehouse_godown', 'madras_terrace_house'],
    typicalFloors: [1, 2],
    landUseMix: 'Industrial refineries, tank farms, fringe village housing',
    vegetation: ['neem', 'banyan'],
    landmarks: ['Manali Industrial Area'],
    source: 'ESTIMATE: GCC Zone II industrial character',
  },
  madhavaram: {
    key: 'madhavaram',
    officialName: 'Madhavaram',
    roman: 'III',
    legacyZoneId: 7,
    streetPattern: 'suburban_irregular',
    plotSizeM: [8, 15, 14, 24],
    buildingTypes: ['madras_terrace_house', 'warehouse_godown', 'concrete_apartment_block'],
    typicalFloors: [1, 4],
    landUseMix: 'Logistics, dairy/depot land, developing residential',
    vegetation: ['neem', 'banyan'],
    landmarks: ['Madhavaram Milk Colony', 'Madhavaram MMBT'],
    source: 'ESTIMATE: GCC Zone III suburban/logistics character',
  },
  tondiarpet: {
    key: 'tondiarpet',
    officialName: 'Tondiarpet',
    roman: 'IV',
    legacyZoneId: 1,
    streetPattern: 'organic_grid_bazaar',
    plotSizeM: [5, 9, 10, 16],
    buildingTypes: ['shophouse_george_town', 'madras_terrace_house', 'warehouse_godown'],
    typicalFloors: [2, 4],
    landUseMix: 'High-density bazaar, textiles, harbour workforce housing',
    vegetation: ['neem', 'coconut_palm'],
    landmarks: ['Washermanpet', 'Tondiarpet High Road'],
    source: 'ESTIMATE: GCC Zone IV dense North Chennai urban grain',
  },
  royapuram: {
    key: 'royapuram',
    officialName: 'Royapuram',
    roman: 'V',
    legacyZoneId: 1,
    streetPattern: 'organic_grid_bazaar',
    plotSizeM: [5, 10, 10, 18],
    buildingTypes: ['shophouse_george_town', 'colonial_heritage_hall', 'warehouse_godown'],
    typicalFloors: [2, 5],
    landUseMix: 'Historic wholesale bazaar, harbour, heritage institutional (non-conforming pre-TNCDBR stock)',
    vegetation: ['banyan', 'neem'],
    landmarks: ['George Town', 'Chennai Port', 'Madras High Court', 'Chennai Central', 'Royapuram Station'],
    source: 'ESTIMATE: GCC Zone V historic George Town / Parry’s Corner grain',
  },
  thiru_vi_ka_nagar: {
    key: 'thiru_vi_ka_nagar',
    officialName: 'Thiru-Vi-Ka Nagar',
    roman: 'VI',
    legacyZoneId: 4,
    streetPattern: 'planned_rectilinear_grid',
    plotSizeM: [7, 12, 12, 18],
    buildingTypes: ['madras_terrace_house', 'concrete_apartment_block', 'shophouse_george_town'],
    typicalFloors: [2, 4],
    landUseMix: 'Dense railway-era residential, workshops, local markets',
    vegetation: ['neem', 'gulmohar'],
    landmarks: ['Perambur Loco Works', 'Purasawalkam'],
    source: 'ESTIMATE: GCC Zone VI railway/residential morphology',
  },
  ambattur: {
    key: 'ambattur',
    officialName: 'Ambattur',
    roman: 'VII',
    legacyZoneId: 7,
    streetPattern: 'industrial_spine',
    plotSizeM: [9, 18, 15, 28],
    buildingTypes: ['warehouse_godown', 'madras_terrace_house', 'concrete_apartment_block'],
    typicalFloors: [1, 4],
    landUseMix: 'Industrial estate, IT parks (2026), residential layouts',
    vegetation: ['neem', 'gulmohar'],
    landmarks: ['Ambattur Industrial Estate', 'Korattur'],
    source: 'ESTIMATE: GCC Zone VII industrial/residential layout',
  },
  anna_nagar: {
    key: 'anna_nagar',
    officialName: 'Anna Nagar',
    roman: 'VIII',
    legacyZoneId: 4,
    streetPattern: 'planned_rectilinear_grid',
    plotSizeM: [10, 18, 16, 26],
    buildingTypes: ['madras_terrace_house', 'concrete_apartment_block', 'hospital_school_block'],
    typicalFloors: [2, 5],
    landUseMix: 'Planned residential avenues, parks, schools, retail spines',
    vegetation: ['neem', 'gulmohar'],
    landmarks: ['Anna Nagar Tower', 'Shenoy Nagar', 'Kilpauk', 'Aminjikarai'],
    source: 'ESTIMATE: GCC Zone VIII TNHB planned grid layout',
  },
  teynampet: {
    key: 'teynampet',
    officialName: 'Teynampet',
    roman: 'IX',
    legacyZoneId: 0,
    streetPattern: 'radial_arterial',
    plotSizeM: [8, 18, 14, 24],
    buildingTypes: ['shophouse_george_town', 'concrete_apartment_block', 'dravidian_temple_gopuram', 'colonial_heritage_hall'],
    typicalFloors: [2, 6],
    landUseMix: 'Core commercial (Anna Salai), coastal heritage (Marina/Mylapore), civic institutions',
    vegetation: ['coconut_palm', 'gulmohar', 'banyan'],
    landmarks: ['Marina Beach', 'Kapaleeshwarar Temple', 'San Thome Basilica', 'LIC Building', 'Gemini Flyover', 'Mylapore'],
    source: 'ESTIMATE: GCC Zone IX commercial & heritage core',
  },
  kodambakkam: {
    key: 'kodambakkam',
    officialName: 'Kodambakkam',
    roman: 'X',
    legacyZoneId: 0,
    streetPattern: 'radial_arterial',
    plotSizeM: [7, 14, 12, 20],
    buildingTypes: ['shophouse_george_town', 'cinema_marquee_hall', 'concrete_apartment_block', 'madras_terrace_house'],
    typicalFloors: [2, 5],
    landUseMix: 'Dense retail (T. Nagar), film studios (Kodambakkam/Vadapalani), mixed apartments',
    vegetation: ['gulmohar', 'neem'],
    landmarks: ['T. Nagar', 'Pondy Bazaar', 'Usman Road', 'Vadapalani Temple', 'Kodambakkam Studios'],
    source: 'ESTIMATE: GCC Zone X retail/studio core',
  },
  valasaravakkam: {
    key: 'valasaravakkam',
    officialName: 'Valasaravakkam',
    roman: 'XI',
    legacyZoneId: 7,
    streetPattern: 'suburban_irregular',
    plotSizeM: [8, 14, 14, 22],
    buildingTypes: ['madras_terrace_house', 'concrete_apartment_block'],
    typicalFloors: [1, 4],
    landUseMix: 'Suburban residential layouts, neighbourhood retail, lakefronts',
    vegetation: ['neem', 'coconut_palm'],
    landmarks: ['Porur', 'Ramapuram', 'Virugambakkam'],
    source: 'ESTIMATE: GCC Zone XI western suburban layout',
  },
  alandur: {
    key: 'alandur',
    officialName: 'Alandur',
    roman: 'XII',
    legacyZoneId: 5,
    streetPattern: 'radial_arterial',
    plotSizeM: [8, 16, 14, 24],
    buildingTypes: ['madras_terrace_house', 'concrete_apartment_block', 'warehouse_godown'],
    typicalFloors: [1, 4],
    landUseMix: 'Airport approach, GST transit spine, mixed residential',
    vegetation: ['neem', 'banyan'],
    landmarks: ['Kathipara Junction', 'Chennai Airport Approach', 'Nanganallur'],
    source: 'ESTIMATE: GCC Zone XII transit/airport gateway',
  },
  adyar: {
    key: 'adyar',
    officialName: 'Adyar',
    roman: 'XIII',
    legacyZoneId: 5,
    streetPattern: 'planned_rectilinear_grid',
    plotSizeM: [10, 20, 16, 28],
    buildingTypes: ['madras_terrace_house', 'concrete_apartment_block', 'hospital_school_block'],
    typicalFloors: [2, 5],
    landUseMix: 'Green residential neighbourhoods, coastal promenade, institutional campuses, Guindy edge',
    vegetation: ['banyan', 'coconut_palm', 'gulmohar'],
    landmarks: ['Guindy Industrial Estate', 'Adyar', 'Besant Nagar', 'Saidapet', 'Velachery'],
    source: 'ESTIMATE: GCC Zone XIII green institutional/coastal character',
  },
  perungudi: {
    key: 'perungudi',
    officialName: 'Perungudi',
    roman: 'XIV',
    legacyZoneId: 6,
    streetPattern: 'industrial_spine',
    plotSizeM: [10, 26, 16, 36],
    buildingTypes: ['it_glass_tower', 'concrete_apartment_block', 'madras_terrace_house'],
    typicalFloors: [2, 12],
    landUseMix: 'OMR IT corridor (2026 towers; 1987 low-rise coastal/marsh edge), residential layouts',
    vegetation: ['gulmohar', 'coconut_palm'],
    landmarks: ['Tidel Park Approach', 'Perungudi', 'Thoraipakkam', 'Madipakkam'],
    source: 'ESTIMATE: GCC Zone XIV IT corridor / marsh-edge character',
  },
  sholinganallur: {
    key: 'sholinganallur',
    officialName: 'Sholinganallur',
    roman: 'XV',
    legacyZoneId: 6,
    streetPattern: 'coastal_linear',
    plotSizeM: [12, 30, 18, 40],
    buildingTypes: ['it_glass_tower', 'concrete_apartment_block', 'madras_terrace_house'],
    typicalFloors: [2, 15],
    landUseMix: 'Southern OMR IT campuses, ECR coastal villas, developing fringe',
    vegetation: ['coconut_palm', 'gulmohar'],
    landmarks: ['Sholinganallur Junction', 'ECR', 'Semmanchery', 'Karapakkam'],
    source: 'ESTIMATE: GCC Zone XV southern OMR/ECR corridor',
  },
};

/** Familiar Chennai neighbourhoods mapped cleanly inside their official GCC zones. */
export const GCC_NEIGHBOURHOODS: readonly GccNeighbourhoodSpec[] = [
  { name: 'T. Nagar', tamilName: 'தி. நகர்', zoneKey: 'kodambakkam', lat: 13.0418, lon: 80.2341 },
  { name: 'George Town', tamilName: 'ஜார்ஜ் டவுன்', zoneKey: 'royapuram', lat: 13.0955, lon: 80.2835 },
  { name: 'Parry’s Corner', tamilName: 'பாரிஸ் கார்னர்', zoneKey: 'royapuram', lat: 13.0885, lon: 80.2882 },
  { name: 'Sowcarpet', tamilName: 'சௌகார்பேட்டை', zoneKey: 'royapuram', lat: 13.0972, lon: 80.2784 },
  { name: 'Royapuram', tamilName: 'ராயபுரம்', zoneKey: 'royapuram', lat: 13.1125, lon: 80.2935 },
  { name: 'Marina Beach', tamilName: 'மெரினா கடற்கரை', zoneKey: 'teynampet', lat: 13.04995, lon: 80.2824 },
  { name: 'Mylapore', tamilName: 'மயிலாப்பூர்', zoneKey: 'teynampet', lat: 13.0338, lon: 80.2699 },
  { name: 'Triplicane', tamilName: 'திருவல்லிக்கேணி', zoneKey: 'teynampet', lat: 13.0588, lon: 80.2756 },
  { name: 'Santhome', tamilName: 'சாந்தோம்', zoneKey: 'teynampet', lat: 13.0336, lon: 80.278 },
  { name: 'Teynampet', tamilName: 'தேனாம்பேட்டை', zoneKey: 'teynampet', lat: 13.0405, lon: 80.2505 },
  { name: 'Nungambakkam', tamilName: 'நுங்கம்பாக்கம்', zoneKey: 'teynampet', lat: 13.0604, lon: 80.2423 },
  { name: 'Egmore', tamilName: 'எழும்பூர்', zoneKey: 'royapuram', lat: 13.078, lon: 80.2616 },
  { name: 'Chennai Central', tamilName: 'சென்னை சென்ட்ரல்', zoneKey: 'royapuram', lat: 13.0827, lon: 80.275 },
  { name: 'Anna Nagar', tamilName: 'அண்ணா நகர்', zoneKey: 'anna_nagar', lat: 13.085, lon: 80.2101 },
  { name: 'Kilpauk', tamilName: 'கீழ்ப்பாக்கம்', zoneKey: 'anna_nagar', lat: 13.0815, lon: 80.2412 },
  { name: 'Perambur', tamilName: 'பெரம்பூர்', zoneKey: 'thiru_vi_ka_nagar', lat: 13.1128, lon: 80.2335 },
  { name: 'Kodambakkam', tamilName: 'கோடம்பாக்கம்', zoneKey: 'kodambakkam', lat: 13.0522, lon: 80.2248 },
  { name: 'Vadapalani', tamilName: 'வடபழனி', zoneKey: 'kodambakkam', lat: 13.05, lon: 80.2121 },
  { name: 'Saidapet', tamilName: 'சைதாப்பேட்டை', zoneKey: 'adyar', lat: 13.0213, lon: 80.2231 },
  { name: 'Guindy', tamilName: 'கிண்டி', zoneKey: 'adyar', lat: 13.0067, lon: 80.2206 },
  { name: 'Adyar', tamilName: 'அடையாறு', zoneKey: 'adyar', lat: 13.0012, lon: 80.2565 },
  { name: 'Besant Nagar', tamilName: 'பெசன்ட் நகர்', zoneKey: 'adyar', lat: 13.0003, lon: 80.2667 },
  { name: 'Velachery', tamilName: 'வேளச்சேரி', zoneKey: 'adyar', lat: 12.9815, lon: 80.218 },
  { name: 'Alandur', tamilName: 'ஆலந்தூர்', zoneKey: 'alandur', lat: 12.9975, lon: 80.2006 },
  { name: 'Valasaravakkam', tamilName: 'வளசரவாக்கம்', zoneKey: 'valasaravakkam', lat: 13.0403, lon: 80.1723 },
  { name: 'Ambattur', tamilName: 'அம்பத்தூர்', zoneKey: 'ambattur', lat: 13.1143, lon: 80.1548 },
  { name: 'Perungudi', tamilName: 'பெருங்குடி', zoneKey: 'perungudi', lat: 12.9611, lon: 80.2446 },
  { name: 'Sholinganallur', tamilName: 'சோழிங்கநல்லூர்', zoneKey: 'sholinganallur', lat: 12.901, lon: 80.2279 },
  { name: 'Thiruvottiyur', tamilName: 'திருவொற்றியூர்', zoneKey: 'thiruvottiyur', lat: 13.1643, lon: 80.3001 },
  { name: 'Manali', tamilName: 'மணலி', zoneKey: 'manali', lat: 13.1667, lon: 80.2667 },
  { name: 'Madhavaram', tamilName: 'மாதவரம்', zoneKey: 'madhavaram', lat: 13.1488, lon: 80.2306 },
  { name: 'Tondiarpet', tamilName: 'தண்டையார்பேட்டை', zoneKey: 'tondiarpet', lat: 13.1286, lon: 80.2882 },
];

/** Default fallback bbox matching `chennai_boundary.geojson` (OSM r1766358). */
const DEFAULT_GCC_BBOX = {
  minLat: 12.851977,
  maxLat: 13.235158,
  minLon: 80.133923,
  maxLon: 80.332898,
} as const;

let activeDataset: GccZoneDataset | null = null;

export function setActiveGccZoneDataset(dataset: GccZoneDataset | null): void {
  activeDataset = dataset;
}

export function getActiveGccZoneDataset(): GccZoneDataset | null {
  return activeDataset;
}

export async function loadGccZoneDataset(
  url = './geo/gcc_zones_15.json'
): Promise<GccZoneDataset | null> {
  if (typeof fetch !== 'function') return activeDataset;
  try {
    const res = await fetch(url);
    if (!res.ok) return activeDataset;
    const data = (await res.json()) as GccZoneDataset;
    if (data && Array.isArray(data.zones) && data.zones.length > 0) {
      activeDataset = data;
      return data;
    }
  } catch {
    // Offline fallback: retain active or embedded centroid lookup
  }
  return activeDataset;
}

export function getNearestNeighbourhood(lat: number, lon: number): GccNeighbourhoodSpec {
  let best = GCC_NEIGHBOURHOODS[0];
  let bestD = Infinity;
  for (let i = 0; i < GCC_NEIGHBOURHOODS.length; i++) {
    const nb = GCC_NEIGHBOURHOODS[i];
    const d = (nb.lat - lat) ** 2 + (nb.lon - lon) ** 2;
    if (d < bestD) {
      bestD = d;
      best = nb;
    }
  }
  return best;
}

/** Converts an official GCC zone ID (`1..15`) back to the legacy `Z0..Z7` rendering bucket. */
export function gccZoneToLegacyZoneId(gccZoneId: number, ds: GccZoneDataset | null = activeDataset): ChennaiZoneId {
  if (ds) {
    const hit = ds.zones.find((z) => z.id === gccZoneId);
    if (hit) return hit.legacyZoneId;
  }
  const list = Object.values(GCC_ZONE_PROFILES);
  const profile = list[gccZoneId - 1];
  return profile ? profile.legacyZoneId : 7;
}

/**
 * Resolves the official GCC zone (1..15, or swapped 1..N), familiar neighbourhood,
 * or Fringe (`id: 0`, `isFringe: true`) for any WGS-84 coordinate.
 */
export function getGccZoneAtLatLon(
  lat: number,
  lon: number,
  ds: GccZoneDataset | null = activeDataset
): GccZoneMatch {
  const nb = getNearestNeighbourhood(lat, lon);
  const bbox = ds?.boundaryBboxLatLon ?? DEFAULT_GCC_BBOX;

  // Outside official GCC boundary -> separate Fringe region
  if (lat < bbox.minLat || lat > bbox.maxLat || lon < bbox.minLon || lon > bbox.maxLon) {
    return {
      id: 0,
      key: 'fringe',
      name: 'Chennai Fringe (Outside GCC)',
      roman: '—',
      isFringe: true,
      enclaveName: null,
      ward: null,
      neighbourhood: nb.name,
      neighbourhoodTamil: nb.tamilName,
      legacyZoneId: 7,
      profile: null,
    };
  }

  // Check separate non-GCC enclaves (e.g. St. Thomas Mount Cantonment)
  if (ds && ds.enclaves.length > 0) {
    for (let i = 0; i < ds.enclaves.length; i++) {
      const enc = ds.enclaves[i];
      if (Math.hypot(lat - enc.lat, lon - enc.lon) < 0.006) {
        return {
          id: 0,
          key: 'fringe',
          name: 'Chennai Fringe (Cantonment Enclave)',
          roman: '—',
          isFringe: true,
          enclaveName: enc.name,
          ward: enc.ward,
          neighbourhood: enc.name,
          neighbourhoodTamil: 'செயின்ட் தாமஸ் மவுண்ட்',
          legacyZoneId: 5,
          profile: null,
        };
      }
    }
  }

  // Primary lookup against swappable GCC ward centroids (exact 200 wards when loaded)
  if (ds && ds.zones.length > 0) {
    let bestZone = ds.zones[0];
    let bestWard: number | null = null;
    let bestD = Infinity;
    for (let i = 0; i < ds.zones.length; i++) {
      const z = ds.zones[i];
      for (let w = 0; w < z.wards.length; w++) {
        const wd = z.wards[w];
        const d = (wd.lat - lat) ** 2 + (wd.lon - lon) ** 2;
        if (d < bestD) {
          bestD = d;
          bestZone = z;
          bestWard = wd.ward;
        }
      }
    }
    const profile = GCC_ZONE_PROFILES[bestZone.key] ?? null;
    return {
      id: bestZone.id,
      key: bestZone.key,
      name: bestZone.name,
      roman: bestZone.roman,
      isFringe: false,
      enclaveName: null,
      ward: bestWard,
      neighbourhood: nb.name,
      neighbourhoodTamil: nb.tamilName,
      legacyZoneId: bestZone.legacyZoneId,
      profile,
    };
  }

  // Lightweight fallback before JSON fetch finishes: resolve via nearest familiar neighbourhood
  const profile = GCC_ZONE_PROFILES[nb.zoneKey] ?? null;
  const fallbackKeys = Object.keys(GCC_ZONE_PROFILES);
  const idx = Math.max(0, fallbackKeys.indexOf(nb.zoneKey));
  return {
    id: idx + 1,
    key: nb.zoneKey,
    name: profile?.officialName ?? nb.name,
    roman: profile?.roman ?? '—',
    isFringe: false,
    enclaveName: null,
    ward: null,
    neighbourhood: nb.name,
    neighbourhoodTamil: nb.tamilName,
    legacyZoneId: profile?.legacyZoneId ?? 7,
    profile,
  };
}

export function getGccZoneAtWorld(
  x: number,
  z: number,
  wuPerMeter = 1.35,
  ds: GccZoneDataset | null = activeDataset
): GccZoneMatch {
  const { lat, lon } = worldToLatLon(x, z, wuPerMeter);
  return getGccZoneAtLatLon(lat, lon, ds);
}
