import type { ChennaiZoneId } from './chennaiRegions';
import { CHENNAI_TALL_BUILDINGS, type ChennaiPeriod } from './chennaiPeriodData';
import { type RegionId, getRegionForZone } from './regions';
import { chennaiLatLonToMacroWorld } from './worldCoords';

/**
 * landmarks.ts — Authoritative Greater Chennai Landmark & District Prop Registry
 *
 * Every real-world anchor includes WGS-84 coordinates, zone/region ID, construction/opening
 * year, period availability (`1987` vs `2026`), provenance `source`, and `confidence`.
 * Missions (Stage 3), cutscenes, fast travel, and 3D render hooks resolve strictly from
 * this registry so zero hardcoded legacy coordinates leak back in.
 */

export type LandmarkType =
  | 'beach'
  | 'temple'
  | 'church'
  | 'fort'
  | 'station'
  | 'tower'
  | 'mall_plaza'
  | 'flyover'
  | 'bridge'
  | 'hill'
  | 'airport'
  | 'park_tower'
  | 'stadium'
  | 'it_park'
  | 'bus_depot'
  | 'level_crossing'
  | 'market'
  | 'heritage_civic';

export interface ChennaiLandmarkSpec {
  readonly id: string;
  readonly nameEn: string;
  readonly nameTa: string;
  readonly lat: number;
  readonly lon: number;
  readonly zoneId: ChennaiZoneId;
  readonly regionId: RegionId;
  readonly type: LandmarkType;
  readonly openingYear: number;
  readonly periodAvailability: 'both' | '2026';
  readonly heightMeters?: number;
  readonly assetId?: string;
  readonly source: string;
  readonly confidence: 'high' | 'medium' | 'low';
}

const CORE_LANDMARKS_RAW: Omit<ChennaiLandmarkSpec, 'regionId' | 'periodAvailability'>[] = [
  // Z2 Coastal / Heritage (Home Region — previously 0 landmarks!)
  { id: 'lm_marina_beach', nameEn: 'Marina Beach', nameTa: 'மெரினா கடற்கரை', lat: 13.0499526, lon: 80.2824026, zoneId: 2, type: 'beach', openingYear: 1881, source: 'OSM natural=beach (ODbL)', confidence: 'high' },
  { id: 'lm_marina_promenade', nameEn: 'Marina Promenade', nameTa: 'மெரினா நடைபாதை', lat: 13.0532, lon: 80.2818, zoneId: 2, type: 'beach', openingYear: 1881, source: 'Kamarajar Salai promenade WGS-84', confidence: 'high' },
  { id: 'lm_marina_lighthouse', nameEn: 'Marina Lighthouse', nameTa: 'மெரினா கலங்கரை விளக்கம்', lat: 13.03963, lon: 80.27942, zoneId: 2, type: 'tower', openingYear: 1977, heightMeters: 46, source: 'DGLL / OSM man_made=lighthouse', confidence: 'high' },
  { id: 'lm_kapaleeshwarar', nameEn: 'Kapaleeshwarar Temple', nameTa: 'கபாலீஸ்வரர் கோயில்', lat: 13.03376, lon: 80.2699156, zoneId: 2, type: 'temple', openingYear: 1600, heightMeters: 37, assetId: 'env_hindu_temple', source: 'OSM amenity=place_of_worship (ODbL)', confidence: 'high' },
  { id: 'lm_santhome_basilica', nameEn: 'San Thome Basilica', nameTa: 'சாந்தோம் பேராலயம்', lat: 13.0335, lon: 80.2776, zoneId: 2, type: 'church', openingYear: 1896, heightMeters: 47, assetId: 'env_dao_yellowshop', source: 'OSM amenity=place_of_worship (ODbL)', confidence: 'high' },
  { id: 'lm_chepauk_stadium', nameEn: 'Chepauk Stadium (MAC)', nameTa: 'சேப்பாக்கம் மைதானம்', lat: 13.0628, lon: 80.2792, zoneId: 2, type: 'stadium', openingYear: 1916, source: 'OSM leisure=stadium (ODbL)', confidence: 'high' },
  { id: 'lm_besant_nagar_beach', nameEn: "Besant Nagar (Elliot's Beach)", nameTa: 'பெசன்ட் நகர் கடற்கரை', lat: 13.0002, lon: 80.2724, zoneId: 2, type: 'beach', openingYear: 1970, source: 'OSM natural=beach (ODbL)', confidence: 'medium' },
  { id: 'lm_napier_bridge', nameEn: 'Napier Bridge', nameTa: 'நேப்பியர் பாலம்', lat: 13.0695, lon: 80.2832, zoneId: 2, type: 'bridge', openingYear: 1869, source: 'OSM bridge=yes (rebuilt 1943)', confidence: 'high' },

  // Z0 Central Commercial (T. Nagar / Anna Salai / Nungambakkam)
  { id: 'lm_lic_building', nameEn: 'LIC Building', nameTa: 'எல்ஐசி கட்டிடம்', lat: 13.0604, lon: 80.2611, zoneId: 0, type: 'tower', openingYear: 1959, heightMeters: 54, source: 'Historic landmark / supplied PDF', confidence: 'high' },
  { id: 'lm_spencers_plaza', nameEn: "Spencer's (Anna Salai)", nameTa: 'ஸ்பென்சர்ஸ் அண்ணா சாலை', lat: 13.0609, lon: 80.2602, zoneId: 0, type: 'mall_plaza', openingYear: 1863, source: 'Historic dept store rebuilt 1991 (see VERIFY.md)', confidence: 'low' },
  { id: 'lm_gemini_flyover', nameEn: 'Gemini Flyover (Anna Flyover)', nameTa: 'ஜெமினி மேம்பாலம்', lat: 13.0528, lon: 80.2512, zoneId: 0, type: 'flyover', openingYear: 1973, source: 'Public PWD / Wikipedia (first flyover in Chennai)', confidence: 'high' },
  { id: 'lm_pondy_bazaar', nameEn: 'Pondy Bazaar Market', nameTa: 'பாண்டி பஜார்', lat: 13.0414, lon: 80.2382, zoneId: 0, type: 'market', openingYear: 1950, source: 'OSM commercial hub (ODbL)', confidence: 'medium' },
  { id: 'lm_madras_hotel_z0', nameEn: 'Anna Salai Grand Hotel', nameTa: 'அண்ணா சாலை விடுதி', lat: 13.0468, lon: 80.2495, zoneId: 0, type: 'heritage_civic', openingYear: 1974, heightMeters: 48, assetId: 'env_melodia_hotel', source: 'Fictional hotel at real Anna Salai parcel', confidence: 'medium' },

  // Z1 Old City / Bazaar (George Town / Royapuram / Harbour)
  { id: 'lm_fort_st_george', nameEn: 'Fort St. George', nameTa: 'புனித ஜார்ஜ் கோட்டை', lat: 13.0797, lon: 80.2874, zoneId: 1, type: 'fort', openingYear: 1644, assetId: 'env_old_residential', source: 'OSM historic=fort (ODbL)', confidence: 'high' },
  { id: 'lm_parrys_corner', nameEn: "Parry's Corner Bazaar", nameTa: 'பாரிஸ் கார்னர்', lat: 13.0892, lon: 80.2875, zoneId: 1, type: 'market', openingYear: 1788, assetId: 'env_old_bazaar_1', source: 'OSM commercial node (ODbL)', confidence: 'high' },
  { id: 'lm_chennai_harbour', nameEn: 'Chennai Harbour Quay', nameTa: 'சென்னை துறைமுகம்', lat: 13.0955, lon: 80.2965, zoneId: 1, type: 'heritage_civic', openingYear: 1881, assetId: 'env_harbour_steamer', source: 'OSM landuse=port (ODbL)', confidence: 'high' },

  // Z3 Transit Core (Egmore / Central / Chintadripet)
  { id: 'lm_chennai_central', nameEn: 'Chennai Central Station', nameTa: 'சென்னை சென்ட்ரல்', lat: 13.0827, lon: 80.275, zoneId: 3, type: 'station', openingYear: 1873, assetId: 'env_dao_train_station', source: 'OSM railway=station (ODbL)', confidence: 'high' },
  { id: 'lm_egmore_station', nameEn: 'Chennai Egmore Station', nameTa: 'சென்னை எழும்பூர்', lat: 13.079444, lon: 80.256667, zoneId: 3, type: 'station', openingYear: 1908, assetId: 'env_dao_train_station', source: 'OSM railway=station (ODbL)', confidence: 'high' },
  { id: 'lm_ripon_building', nameEn: 'Ripon Building', nameTa: 'ரிப்பன் கட்டிடம்', lat: 13.0819, lon: 80.2719, zoneId: 3, type: 'heritage_civic', openingYear: 1913, assetId: 'env_dao_bankless', source: 'OSM historic=building (ODbL)', confidence: 'high' },
  { id: 'lm_cooum_bridge_chintadripet', nameEn: 'Chintadripet Cooum Bridge', nameTa: 'சிந்தாதிரிப்பேட்டை கூவம் பாலம்', lat: 13.0712, lon: 80.2688, zoneId: 3, type: 'bridge', openingYear: 1955, source: 'OSM Cooum crossing (ODbL)', confidence: 'low' },

  // Z4 Planned Residential (Anna Nagar / Kilpauk / Perambur)
  { id: 'lm_anna_nagar_tower', nameEn: 'Anna Nagar Tower Park', nameTa: 'அண்ணா நகர் கோபுரம்', lat: 13.085, lon: 80.2101, zoneId: 4, type: 'park_tower', openingYear: 1968, heightMeters: 41, source: 'World Trade Fair 1968 tower (OSM)', confidence: 'high' },
  { id: 'lm_perambur_works', nameEn: 'Perambur Railway Station & Works', nameTa: 'பெரம்பூர் ரயில் நிலையம்', lat: 13.1079, lon: 80.2449, zoneId: 4, type: 'station', openingYear: 1856, source: 'Southern Railway heritage station', confidence: 'high' },
  { id: 'lm_perambur_crossing', nameEn: 'Perambur Level Crossing', nameTa: 'பெரம்பூர் ரயில்வே கேட்', lat: 13.1072, lon: 80.2442, zoneId: 4, type: 'level_crossing', openingYear: 1920, source: 'Approx rail corridor crossing (VERIFY.md)', confidence: 'low' },

  // Z5 South-West Mixed (Guindy / Saidapet / Velachery / Adyar / St. Thomas Mount)
  { id: 'lm_guindy_estate', nameEn: 'Guindy Industrial Estate', nameTa: 'கிண்டி தொழிற்பேட்டை', lat: 13.0067, lon: 80.2206, zoneId: 5, type: 'heritage_civic', openingYear: 1958, assetId: 'env_dao_factory', source: 'SIDCO Guindy estate WGS-84', confidence: 'high' },
  { id: 'lm_st_thomas_mount', nameEn: 'St. Thomas Mount', nameTa: 'பரங்கிமலை', lat: 13.0055, lon: 80.1943, zoneId: 5, type: 'hill', openingYear: 1523, heightMeters: 60, source: 'Parangimalai WGS-84 (~60 m)', confidence: 'medium' },
  { id: 'lm_adyar_bridge', nameEn: 'Thiru-Vi-Ka Bridge (Adyar)', nameTa: 'திரு-வி-க பாலம் (அடையாறு)', lat: 13.0145, lon: 80.2598, zoneId: 5, type: 'bridge', openingYear: 1973, source: 'Adyar River crossing WGS-84', confidence: 'high' },
  { id: 'lm_madhya_kailash', nameEn: 'Madhya Kailash Junction', nameTa: 'மத்திய கைலாஷ்', lat: 13.0058, lon: 80.2494, zoneId: 5, type: 'flyover', openingYear: 1976, source: 'Temple junction; modern flyover plans post-2020 (VERIFY.md)', confidence: 'low' },
  { id: 'lm_kathipara_cloverleaf', nameEn: 'Kathipara Cloverleaf Flyover', nameTa: 'கத்திப்பாரா மேம்பாலம்', lat: 13.0065, lon: 80.2031, zoneId: 5, type: 'flyover', openingYear: 2008, source: 'NHAI cloverleaf inaugurated Oct 2008', confidence: 'high' },
  { id: 'lm_adyar_bus_depot', nameEn: 'Adyar MTC Bus Depot', nameTa: 'அடையாறு பேருந்து பணிமனை', lat: 13.0068, lon: 80.2558, zoneId: 5, type: 'bus_depot', openingYear: 1972, assetId: 'veh_mtc_coach_alt', source: 'MTC depot WGS-84', confidence: 'low' },

  // Z6 OMR IT Corridor (previously 0 landmarks! — modern IT hubs strictly 2026)
  { id: 'lm_tidel_park', nameEn: 'TIDEL Park (Taramani)', nameTa: 'டைடல் பார்க்', lat: 12.9896, lon: 80.2485, zoneId: 6, type: 'it_park', openingYear: 2000, heightMeters: 52, source: 'TIDEL Park opened Jul 2000', confidence: 'high' },
  { id: 'lm_omr_perungudi_hub', nameEn: 'OMR Perungudi IT Hub', nameTa: 'பெருங்குடி தகவல் தொழில்நுட்பம்', lat: 12.9612, lon: 80.2425, zoneId: 6, type: 'it_park', openingYear: 2008, heightMeters: 78, assetId: 'env_omr_tower', source: 'OMR IT corridor WGS-84', confidence: 'medium' },
  { id: 'lm_omr_sholinganallur', nameEn: 'Sholinganallur IT Junction', nameTa: 'சோழிங்கநல்லூர் சந்திப்பு', lat: 12.901, lon: 80.2279, zoneId: 6, type: 'it_park', openingYear: 2008, source: 'OMR corridor hub WGS-84', confidence: 'medium' },

  // Z7 ORR / Fringe (previously 0 landmarks!)
  { id: 'lm_chennai_airport', nameEn: 'Chennai Airport (Meenambakkam)', nameTa: 'சென்னை விமான நிலையம்', lat: 12.9941, lon: 80.1709, zoneId: 7, type: 'airport', openingYear: 1932, source: 'MAA / Meenambakkam runway 07 WGS-84', confidence: 'high' },
  { id: 'lm_koyambedu_parclo', nameEn: 'Koyambedu Parclo Flyover & CMBT', nameTa: 'கோயம்பேடு மேம்பாலம்', lat: 13.0696, lon: 80.2054, zoneId: 7, type: 'flyover', openingYear: 2002, source: 'CMBT Nov 2002 / flyover 2008', confidence: 'high' },
  { id: 'lm_ambattur_crossing', nameEn: 'Ambattur Industrial Crossing', nameTa: 'அம்பத்தூர் ரயில்வே கேட்', lat: 13.1143, lon: 80.1548, zoneId: 7, type: 'level_crossing', openingYear: 1964, source: 'Ambattur Estate / rail corridor', confidence: 'low' },
  { id: 'lm_orr_west_depot', nameEn: 'Avadi / ORR Bus Depot', nameTa: 'ஆவடி வெளிவட்ட பணிமனை', lat: 13.118, lon: 80.149, zoneId: 7, type: 'bus_depot', openingYear: 1978, source: 'Approx western fringe depot (VERIFY.md)', confidence: 'low' },
];

// Include modern 2026 high-rise towers supplied from CHENNAI_TALL_BUILDINGS (no duplicate LIC)
const TALL_TOWER_LANDMARKS: Omit<ChennaiLandmarkSpec, 'regionId' | 'periodAvailability'>[] = CHENNAI_TALL_BUILDINGS
  .filter(
    (t) =>
      t.id !== 'lic_building' &&
      !t.existedIn1987 &&
      t.lat >= 12.8 &&
      t.lat <= 13.26 &&
      t.lon >= 80.05 &&
      t.lon <= 80.35
  )
  .map((t) => {
    const zId: ChennaiZoneId =
      t.lat < 12.98 ? 6 : t.lon < 80.19 ? 7 : t.lat > 13.065 ? 4 : t.lon > 80.265 ? 2 : 0;
    const parsedYear = Number.parseInt(t.year.replace(/[^0-9]/g, '').slice(0, 4), 10);
    return {
      id: `lm_tower_${t.id}`,
      nameEn: t.name,
      nameTa: t.name,
      lat: t.lat,
      lon: t.lon,
      zoneId: zId,
      type: 'tower' as LandmarkType,
      openingYear: Number.isFinite(parsedYear) && parsedYear >= 1988 ? parsedYear : 2026,
      heightMeters: t.heightM,
      source: 'Supplied Chennai Tall Buildings PDF',
      confidence: 'medium' as const,
    };
  });

export const CHENNAI_LANDMARKS: readonly ChennaiLandmarkSpec[] = [
  ...CORE_LANDMARKS_RAW,
  ...TALL_TOWER_LANDMARKS,
].map((lm) => ({
  ...lm,
  regionId: getRegionForZone(lm.zoneId).id,
  periodAvailability: lm.openingYear <= 1987 ? 'both' : '2026',
}));

export const LANDMARK_BY_ID: Readonly<Record<string, ChennaiLandmarkSpec>> = Object.fromEntries(
  CHENNAI_LANDMARKS.map((l) => [l.id, l])
);

export function getLandmarksByZone(zoneId: ChennaiZoneId, period: ChennaiPeriod = '1987'): ChennaiLandmarkSpec[] {
  return CHENNAI_LANDMARKS.filter(
    (l) => l.zoneId === zoneId && (period === '2026' || l.periodAvailability === 'both')
  );
}

export function resolveLandmarkWorld(id: string, wuPerM = 1.35): { x: number; z: number; spec: ChennaiLandmarkSpec } | null {
  const spec = LANDMARK_BY_ID[id];
  if (!spec) return null;
  const pt = chennaiLatLonToMacroWorld(spec.lat, spec.lon, wuPerM);
  return { x: pt.x, z: pt.z, spec };
}

export interface DistrictPropAnchor {
  readonly id: string;
  readonly kind: 'kattumaram_boats' | 'temple_tank' | 'market_stalls' | 'it_campus_plaza' | 'bus_depot_yard' | 'level_crossing_gate';
  readonly zoneId: ChennaiZoneId;
  readonly lat: number;
  readonly lon: number;
  readonly era: 'both' | '2026';
}

export const CHENNAI_DISTRICT_PROP_ANCHORS: readonly DistrictPropAnchor[] = [
  { id: 'prop_z2_boats', kind: 'kattumaram_boats', zoneId: 2, lat: 13.0365, lon: 80.2802, era: 'both' },
  { id: 'prop_z2_temple_tank', kind: 'temple_tank', zoneId: 2, lat: 13.0338, lon: 80.2688, era: 'both' },
  { id: 'prop_z2_market', kind: 'market_stalls', zoneId: 2, lat: 13.0345, lon: 80.2708, era: 'both' },
  { id: 'prop_z6_it_plaza_1', kind: 'it_campus_plaza', zoneId: 6, lat: 12.9896, lon: 80.2485, era: '2026' },
  { id: 'prop_z6_it_plaza_2', kind: 'it_campus_plaza', zoneId: 6, lat: 12.9612, lon: 80.2425, era: '2026' },
  { id: 'prop_z7_bus_depot', kind: 'bus_depot_yard', zoneId: 7, lat: 13.118, lon: 80.149, era: 'both' },
  { id: 'prop_z7_crossing', kind: 'level_crossing_gate', zoneId: 7, lat: 13.1143, lon: 80.1548, era: 'both' },
  { id: 'prop_z4_crossing', kind: 'level_crossing_gate', zoneId: 4, lat: 13.1072, lon: 80.2442, era: 'both' },
];

export function getDistrictPropAnchors(zoneId: ChennaiZoneId, period: ChennaiPeriod): DistrictPropAnchor[] {
  return CHENNAI_DISTRICT_PROP_ANCHORS.filter(
    (p) => p.zoneId === zoneId && (period === '2026' || p.era === 'both')
  );
}

export interface OsmDensityGapReport {
  readonly zoneId: ChennaiZoneId;
  readonly buildings: number;
  readonly roads: number;
  readonly buildingsPerRoad: number;
  readonly needsInfillPatch: boolean;
}

/** Detects zones where real OSM building density lags road density (e.g. Z4 & Z7). */
export function detectOsmDensityGaps(
  buildingsByZone: readonly number[],
  roadsByZone: readonly number[],
  minBuildingsPerRoad = 0.85
): OsmDensityGapReport[] {
  const out: OsmDensityGapReport[] = [];
  for (let z = 0; z < 8; z++) {
    const b = buildingsByZone[z] ?? 0;
    const r = Math.max(1, roadsByZone[z] ?? 0);
    const ratio = b / r;
    out.push({
      zoneId: z as ChennaiZoneId,
      buildings: b,
      roads: roadsByZone[z] ?? 0,
      buildingsPerRoad: Number(ratio.toFixed(2)),
      needsInfillPatch: ratio < minBuildingsPerRoad,
    });
  }
  return out;
}
