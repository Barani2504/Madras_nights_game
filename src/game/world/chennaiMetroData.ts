import type { ChennaiPeriod } from './chennaiPeriodData';
import { chennaiLatLonToMacroWorld } from './worldCoords';

/**
 * chennaiMetroData.ts — Official Chennai Metro Rail Limited (CMRL) Phase 1 & Phase 2 Data
 *
 * Phase 1 (Operational, 54.1 km, 41 stations — 2026 mode only):
 *  - Blue Line (Corridor 1): Wimco Nagar Depot <-> Chennai International Airport (26 stations)
 *  - Green Line (Corridor 2): Chennai Central <-> St. Thomas Mount (17 stations)
 *  - Interchanges: Chennai Central & Alandur
 *
 * Phase 2 (Under Construction, 118.9 km, 128 stations — 2026 mode only):
 *  - Corridor 3: Madhavaram -> SIPCOT
 *  - Corridor 4: Light House -> Poonamallee
 *  - Corridor 5: Madhavaram -> Sholinganallur
 *
 * In `1987` mode (default), Metro returns empty — construction started in 2009.
 */

export type MetroLineId = 'blue' | 'green' | 'corridor3' | 'corridor4' | 'corridor5';

export interface MetroStationSpec {
  readonly name: string;
  readonly lat: number;
  readonly lon: number;
  readonly underground?: boolean;
  readonly interchange?: boolean;
  readonly depot?: boolean;
}

export interface MetroLineSpec {
  readonly id: MetroLineId;
  readonly name: string;
  readonly status: 'operational' | 'under_construction';
  readonly phase: 1 | 2;
  readonly colorHex: string;
  readonly lengthKm: number;
  readonly totalStationCount: number;
  readonly stations: readonly MetroStationSpec[];
}

export const CHENNAI_METRO_LINES: readonly MetroLineSpec[] = [
  {
    id: 'blue',
    name: 'Blue Line (Corridor 1)',
    status: 'operational',
    phase: 1,
    colorHex: '#3281c4',
    lengthKm: 23.085,
    totalStationCount: 26,
    stations: [
      { name: 'Wimco Nagar Depot', lat: 13.1865, lon: 80.3095, depot: true },
      { name: 'Wimco Nagar', lat: 13.1810, lon: 80.3082 },
      { name: 'Thiruvottiyur', lat: 13.1680, lon: 80.3046 },
      { name: 'Thiruvottiyur Theradi', lat: 13.1592, lon: 80.3030 },
      { name: 'Kaladipet', lat: 13.1502, lon: 80.3016 },
      { name: 'Tollgate', lat: 13.1415, lon: 80.2995 },
      { name: 'New Washermenpet', lat: 13.1332, lon: 80.2968 },
      { name: 'Tondiarpet', lat: 13.1260, lon: 80.2932 },
      { name: 'Sir Thiyagaraya College', lat: 13.1165, lon: 80.2896 },
      { name: 'Washermanpet', lat: 13.1072, lon: 80.2825, underground: true },
      { name: 'Mannadi', lat: 13.0958, lon: 80.2845, underground: true },
      { name: 'High Court', lat: 13.0872, lon: 80.2842, underground: true },
      { name: 'Chennai Central', lat: 13.0818, lon: 80.2735, underground: true, interchange: true },
      { name: 'Government Estate', lat: 13.0695, lon: 80.2725, underground: true },
      { name: 'LIC', lat: 13.0642, lon: 80.2660, underground: true },
      { name: 'Thousand Lights', lat: 13.0580, lon: 80.2580, underground: true },
      { name: 'AG-DMS', lat: 13.0450, lon: 80.2498, underground: true },
      { name: 'Teynampet', lat: 13.0385, lon: 80.2465, underground: true },
      { name: 'Nandanam', lat: 13.0315, lon: 80.2412, underground: true },
      { name: 'Saidapet', lat: 13.0235, lon: 80.2280, underground: true },
      { name: 'Little Mount', lat: 13.0148, lon: 80.2242 },
      { name: 'Guindy', lat: 13.0092, lon: 80.2130 },
      { name: 'Arignar Anna Alandur', lat: 13.0040, lon: 80.2012, interchange: true },
      { name: 'OTA-Nanganallur Road', lat: 12.9990, lon: 80.1940 },
      { name: 'Meenambakkam', lat: 12.9875, lon: 80.1765 },
      { name: 'Chennai International Airport', lat: 12.9808, lon: 80.1642 },
    ],
  },
  {
    id: 'green',
    name: 'Green Line (Corridor 2)',
    status: 'operational',
    phase: 1,
    colorHex: '#16a34a',
    lengthKm: 22.0,
    totalStationCount: 17,
    stations: [
      { name: 'Chennai Central', lat: 13.0818, lon: 80.2735, underground: true, interchange: true },
      { name: 'Egmore', lat: 13.0794, lon: 80.2602, underground: true },
      { name: 'Nehru Park', lat: 13.0785, lon: 80.2500, underground: true },
      { name: 'Kilpauk', lat: 13.0772, lon: 80.2428, underground: true },
      { name: 'Pachaiyappa’s College', lat: 13.0755, lon: 80.2320, underground: true },
      { name: 'Shenoy Nagar', lat: 13.0785, lon: 80.2250, underground: true },
      { name: 'Anna Nagar East', lat: 13.0848, lon: 80.2185, underground: true },
      { name: 'Anna Nagar Tower', lat: 13.0850, lon: 80.2082, underground: true },
      { name: 'Thirumangalam', lat: 13.0852, lon: 80.1995, underground: true },
      { name: 'Koyambedu', lat: 13.0736, lon: 80.1948, depot: true },
      { name: 'CMBT', lat: 13.0684, lon: 80.2040 },
      { name: 'Arumbakkam', lat: 13.0622, lon: 80.2116 },
      { name: 'Vadapalani', lat: 13.0508, lon: 80.2122 },
      { name: 'Ashok Nagar', lat: 13.0355, lon: 80.2112 },
      { name: 'Ekkattuthangal', lat: 13.0168, lon: 80.2055 },
      { name: 'Alandur', lat: 13.0040, lon: 80.2012, interchange: true },
      { name: 'St. Thomas Mount', lat: 12.9950, lon: 80.1982 },
    ],
  },
  {
    id: 'corridor3',
    name: 'Phase 2 Corridor 3 (Madhavaram → SIPCOT)',
    status: 'under_construction',
    phase: 2,
    colorHex: '#a855f7',
    lengthKm: 45.8,
    totalStationCount: 49,
    stations: [
      { name: 'Madhavaram High Road', lat: 13.1495, lon: 80.2330 },
      { name: 'Sembiyam', lat: 13.1180, lon: 80.2360 },
      { name: 'Ayanavaram', lat: 13.0990, lon: 80.2320 },
      { name: 'Otteri', lat: 13.0920, lon: 80.2465 },
      { name: 'Perambur Barracks Road', lat: 13.0965, lon: 80.2535 },
      { name: 'Purasaiwalkam', lat: 13.0890, lon: 80.2535 },
      { name: 'Chetpet', lat: 13.0725, lon: 80.2440 },
      { name: 'Sterling Road', lat: 13.0655, lon: 80.2448 },
      { name: 'Nungambakkam', lat: 13.0595, lon: 80.2485 },
      { name: 'Thousand Lights', lat: 13.0580, lon: 80.2580, underground: true, interchange: true },
      { name: 'Royapettah', lat: 13.0535, lon: 80.2640, underground: true },
      { name: 'Dr. Radhakrishnan Salai', lat: 13.0445, lon: 80.2680, underground: true },
      { name: 'Thirumayilai', lat: 13.0335, lon: 80.2698, underground: true },
      { name: 'Mandaiveli', lat: 13.0245, lon: 80.2675, underground: true },
      { name: 'Adyar Depot', lat: 13.0040, lon: 80.2540 },
      { name: 'Perungudi', lat: 12.9655, lon: 80.2460 },
      { name: 'Thoraipakkam', lat: 12.9480, lon: 80.2440 },
      { name: 'Karapakkam', lat: 12.9210, lon: 80.2310 },
      { name: 'Sholinganallur', lat: 12.9005, lon: 80.2275, interchange: true },
      { name: 'Semmenchery', lat: 12.8680, lon: 80.2260 },
      { name: 'Siruseri', lat: 12.8250, lon: 80.2190 },
    ],
  },
  {
    id: 'corridor4',
    name: 'Phase 2 Corridor 4 (Light House → Poonamallee)',
    status: 'under_construction',
    phase: 2,
    colorHex: '#f97316',
    lengthKm: 26.1,
    totalStationCount: 28,
    stations: [
      { name: 'Light House', lat: 13.0398, lon: 80.2793, underground: true },
      { name: 'Kutchery Road', lat: 13.0355, lon: 80.2705, underground: true },
      { name: 'Alwarpet', lat: 13.0330, lon: 80.2540, underground: true },
      { name: 'Bharathidasan Road', lat: 13.0365, lon: 80.2480, underground: true },
      { name: 'Boat Club', lat: 13.0285, lon: 80.2450, underground: true },
      { name: 'Panagal Park', lat: 13.0418, lon: 80.2341, underground: true },
      { name: 'Alapakkam', lat: 13.0475, lon: 80.1680 },
      { name: 'Poonamallee Bypass', lat: 13.0470, lon: 80.1180 },
    ],
  },
  {
    id: 'corridor5',
    name: 'Phase 2 Corridor 5 (Madhavaram → Sholinganallur)',
    status: 'under_construction',
    phase: 2,
    colorHex: '#ef4444',
    lengthKm: 47.0,
    totalStationCount: 51,
    stations: [
      { name: 'Madhavaram Milk Colony', lat: 13.1510, lon: 80.2315 },
      { name: 'Velmurugan Nagar', lat: 13.1160, lon: 80.2140 },
      { name: 'Sastri Nagar', lat: 13.1020, lon: 80.2070 },
      { name: 'Thirumangalam', lat: 13.0852, lon: 80.1995, interchange: true },
      { name: 'Anna Nagar Depot', lat: 13.0815, lon: 80.1910 },
      { name: 'Alandur', lat: 13.0040, lon: 80.2012, interchange: true },
      { name: 'Srinivasan Nagar', lat: 12.9430, lon: 80.2090 },
      { name: 'Sholinganallur', lat: 12.9005, lon: 80.2275, interchange: true },
    ],
  },
] as const;

export function getMetroNetworkForPeriod(period: ChennaiPeriod): readonly MetroLineSpec[] {
  // Chennai Metro did not exist in 1987 (construction started 2009)
  return period === '2026' ? CHENNAI_METRO_LINES : [];
}

export function getOperationalMetroLines(period: ChennaiPeriod): readonly MetroLineSpec[] {
  return getMetroNetworkForPeriod(period).filter((l) => l.status === 'operational');
}

export function getUnderConstructionMetroLines(period: ChennaiPeriod): readonly MetroLineSpec[] {
  return getMetroNetworkForPeriod(period).filter((l) => l.status === 'under_construction');
}

/** Returns unique operational Phase 1 station count (Chennai Central & Alandur shared = 41 unique). */
export function getUniqueOperationalStationCount(period: ChennaiPeriod): number {
  if (period !== '2026') return 0;
  const seen = new Set<string>();
  for (const line of getOperationalMetroLines(period)) {
    for (const s of line.stations) {
      // Normalize interchange alias ("Arignar Anna Alandur" === "Alandur")
      const key = s.name.toLowerCase().includes('alandur') ? 'alandur' : s.name.toLowerCase();
      seen.add(key);
    }
  }
  return seen.size;
}

export interface NearestMetroStationMatch {
  readonly lineId: MetroLineId;
  readonly lineName: string;
  readonly colorHex: string;
  readonly station: MetroStationSpec;
  readonly x: number;
  readonly z: number;
  readonly distanceWu: number;
}

/** Finds the nearest operational CMRL Metro station to a macro world coordinate (2026 only). */
export function findNearestMetroStation(
  macroX: number,
  macroZ: number,
  period: ChennaiPeriod,
  maxDistWu = 900
): NearestMetroStationMatch | null {
  const op = getOperationalMetroLines(period);
  let best: NearestMetroStationMatch | null = null;
  let bestDist = maxDistWu;
  for (const line of op) {
    for (const st of line.stations) {
      const p = chennaiLatLonToMacroWorld(st.lat, st.lon);
      const d = Math.hypot(p.x - macroX, p.z - macroZ);
      if (d < bestDist) {
        bestDist = d;
        best = {
          lineId: line.id,
          lineName: line.name,
          colorHex: line.colorHex,
          station: st,
          x: p.x,
          z: p.z,
          distanceWu: d,
        };
      }
    }
  }
  return best;
}

/** Computes CMRL metro fare in rupees between two station indices (₹10–₹50). */
export function computeMetroFareInr(stationHops: number): number {
  const hops = Math.max(1, Math.abs(Math.round(stationHops)));
  return Math.min(50, 10 + Math.floor(hops / 3) * 10);
}
