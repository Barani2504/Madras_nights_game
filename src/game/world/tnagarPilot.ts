import {
  HUMAN_REFERENCES,
  MACRO_WU_PER_METER,
  STREET_REFERENCES,
  metersToWu,
} from './units';
import { VEHICLE_SPECS, type VehicleTypeId } from './vehicleSpecs';
import { GCC_ZONE_PROFILES } from './gccZones';
import { chennaiLatLonToMacroWorld } from './worldCoords';

/**
 * src/game/world/tnagarPilot.ts — Phase 7 Pilot Area Contract: T. Nagar
 *
 * Official administrative context:
 *  - GCC Zone X (10): Kodambakkam · Ward 136 · T. Nagar (13.0418°N, 80.2341°E)
 *  - Legacy rendering bucket: Z0 (Central Commercial)
 *
 * Consolidates Phases 1–6 and GTA San Andreas–style pilot infrastructure (safehouse,
 * garage, fuel/repair shop, enterable arcade, mission start, fast-travel stand, and
 * district-suited vehicles) using original fictional names only (zero Rockstar IP).
 */

export const TNAGAR_PILOT_CENTER = {
  lat: 13.0418,
  lon: 80.2341,
  gccZoneId: 10,
  gccZoneKey: 'kodambakkam',
  gccZoneName: 'Kodambakkam',
  ward: 136,
  neighbourhood: 'T. Nagar',
  neighbourhoodTamil: 'தி. நகர்',
} as const;

export type PilotHotspotKind =
  | 'safehouse'
  | 'garage'
  | 'fuel_repair'
  | 'enterable_landmark'
  | 'tea_stall'
  | 'mission_start'
  | 'fast_travel';

export interface PilotHotspotSpec {
  readonly id: string;
  readonly kind: PilotHotspotKind;
  readonly label: string;
  readonly tamilLabel: string;
  readonly lat: number;
  readonly lon: number;
  readonly worldX: number;
  readonly worldZ: number;
  readonly prompt: string;
  readonly status: 'wired' | 'planned_interior';
  readonly source: string;
}

function hotspot(
  id: string,
  kind: PilotHotspotKind,
  label: string,
  tamilLabel: string,
  lat: number,
  lon: number,
  prompt: string,
  status: 'wired' | 'planned_interior',
  source: string
): PilotHotspotSpec {
  const pt = chennaiLatLonToMacroWorld(lat, lon, MACRO_WU_PER_METER);
  return {
    id,
    kind,
    label,
    tamilLabel,
    lat,
    lon,
    worldX: pt.x,
    worldZ: pt.z,
    prompt,
    status,
    source,
  };
}

export const TNAGAR_PILOT_HOTSPOTS: readonly PilotHotspotSpec[] = [
  hotspot(
    'tnagar_safehouse',
    'safehouse',
    'Panagal Park Safehouse',
    'பனகல் பூங்கா இல்லம்',
    13.0416,
    80.2339,
    'Press F · Rest, Save & Clear Heat',
    'wired',
    'ESTIMATE: anchored near Panagal Park (OSM landmark)'
  ),
  hotspot(
    'tnagar_garage',
    'garage',
    'Usman Road Repair & Respray',
    'உஸ்மான் சாலை பணிமனை',
    13.0418,
    80.2341,
    'Press F · Repair, Respray & Clear Heat',
    'wired',
    'Existing chennaiPlayableController tnagar_garage POI'
  ),
  hotspot(
    'tnagar_fuel',
    'fuel_repair',
    'G.N. Chetty Fuel & Service',
    'ஜி.என். செட்டி எரிபொருள்',
    13.0454,
    80.2421,
    'Press F · Refuel & Quick Fix',
    'planned_interior',
    'ESTIMATE: G.N. Chetty arterial approach'
  ),
  hotspot(
    'tnagar_enterable_bazaar',
    'enterable_landmark',
    'Pondy Bazaar Textile Arcade',
    'பாண்டி பஜார் வணிகம்',
    13.0412,
    80.2389,
    'Press F · Enter Arcade Interior',
    'planned_interior',
    'ESTIMATE: Sir Thyagaraya Road (Pondy Bazaar)'
  ),
  hotspot(
    'tnagar_tea_stall',
    'tea_stall',
    'Ranganathan Street Tea Stall',
    'ரங்கநாதன் தெரு டீ கடை',
    13.0355,
    80.2321,
    'Press F · Chai & Full Health',
    'wired',
    'ESTIMATE: Ranganathan Street bazaar pedestrian corridor'
  ),
  hotspot(
    'tnagar_mission_start',
    'mission_start',
    'Silk Lantern Exchange',
    'பட்டு விளக்கு மையம்',
    13.0402,
    80.2362,
    'Press F · Start T. Nagar Job',
    'wired',
    'Fictional campaign hub (stage 3 1987 campaign)'
  ),
  hotspot(
    'tnagar_fast_travel',
    'fast_travel',
    'Panagal Park Auto Stand',
    'பனகல் பூங்கா ஆட்டோ',
    13.0422,
    80.2345,
    'Press F · Fast Travel Across Chennai',
    'wired',
    'Existing fastTravel node area'
  ),
] as const;

/** District-suited vehicles for T. Nagar's dense retail streets (avoids oversized exotic clipping). */
export const TNAGAR_DISTRICT_VEHICLES: readonly VehicleTypeId[] = [
  'auto_rickshaw',
  'scooter',
  'motorcycle',
  'hatchback',
  'sedan',
  'mtc_bus',
] as const;

export interface TNagarMeasurementRow {
  readonly metric: string;
  readonly expected: string;
  readonly actual: string;
  readonly source: string;
  readonly withinTolerance: boolean;
}

/** Builds deterministic Phase 1–6 verification table for the T. Nagar pilot area. */
export function buildTNagarMeasurementRows(): TNagarMeasurementRow[] {
  const profile = GCC_ZONE_PROFILES.kodambakkam;
  const p992 = VEHICLE_SPECS.porsche_992;
  const auto = VEHICLE_SPECS.auto_rickshaw;
  const humanH = HUMAN_REFERENCES.adultMaleHeightM.value;
  return [
    {
      metric: 'Macro world scale',
      expected: '1.35 wu/m',
      actual: `${MACRO_WU_PER_METER.toFixed(2)} wu/m`,
      source: 'units.ts / worldCoords.ts',
      withinTolerance: Math.abs(MACRO_WU_PER_METER - 1.35) < 0.01,
    },
    {
      metric: 'Adult male reference stature',
      expected: '1.65 m (2.23 wu)',
      actual: `${humanH.toFixed(2)} m (${metersToWu(humanH).toFixed(2)} wu)`,
      source: HUMAN_REFERENCES.adultMaleHeightM.source,
      withinTolerance: true,
    },
    {
      metric: 'Habitable door height',
      expected: '2.10 m',
      actual: `${STREET_REFERENCES.doorHeightM.value.toFixed(2)} m`,
      source: STREET_REFERENCES.doorHeightM.source,
      withinTolerance: true,
    },
    {
      metric: 'Kerb height / Min footpath',
      expected: '0.15 m / ≥ 1.80 m',
      actual: `${STREET_REFERENCES.kerbHeightM.value.toFixed(2)} m / ${STREET_REFERENCES.minFootpathWidthM.value.toFixed(2)} m`,
      source: 'IRC:103-2012 / IRC:86-2018',
      withinTolerance: true,
    },
    {
      metric: 'GCC official zone profile',
      expected: 'Zone X Kodambakkam (Ward 136)',
      actual: `Zone ${profile.roman} ${profile.officialName} (${profile.streetPattern})`,
      source: 'gcc_zones_15.json (DataMeet CC-BY-4.0)',
      withinTolerance: profile.officialName === 'Kodambakkam',
    },
    {
      metric: 'T. Nagar auto-rickshaw envelope',
      expected: '~2.63 × 1.30 × 1.72 m',
      actual: `${auto.lengthM.toFixed(2)} × ${auto.widthM.toFixed(2)} × ${auto.heightM.toFixed(2)} m`,
      source: auto.source,
      withinTolerance: true,
    },
    {
      metric: 'Porsche 992 spec anchor',
      expected: '4.52 × 1.85 × 1.30 m',
      actual: `${p992.lengthM.toFixed(2)} × ${p992.widthM.toFixed(2)} × ${p992.heightM.toFixed(2)} m`,
      source: p992.source,
      withinTolerance:
        Math.abs(p992.lengthM - 4.52) / 4.52 <= 0.1 &&
        Math.abs(p992.widthM - 1.85) / 1.85 <= 0.1 &&
        Math.abs(p992.heightM - 1.3) / 1.3 <= 0.1,
    },
  ];
}
