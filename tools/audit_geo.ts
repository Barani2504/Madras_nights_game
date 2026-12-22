import fs from 'node:fs';
import path from 'node:path';
import {
  parseMng1Binary,
  decodeRoadsLayer,
  decodeBuildingsLayer,
  decodeWaterLayer,
  decodeRailLayer,
  decodeFootpathsLayer,
  decodeLanduseLayer,
  decodeMetroLayer,
} from '../src/game/world/chennaiGeoLoader';

const ROOT = process.cwd();
const GEO_DIR = path.join(ROOT, 'public', 'geo');

function readBuf(name: string): ArrayBuffer {
  const raw = fs.readFileSync(path.join(GEO_DIR, name));
  return raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
}

const files = fs
  .readdirSync(GEO_DIR)
  .sort()
  .map((name) => ({
    name,
    bytes: fs.statSync(path.join(GEO_DIR, name)).size,
  }));

const meta = JSON.parse(fs.readFileSync(path.join(GEO_DIR, 'chennai_geo_meta.json'), 'utf8'));

// Roads
const roadsLayer = parseMng1Binary(readBuf('roads.bin'));
const roads = decodeRoadsLayer(roadsLayer);
const byClass: Record<string, number> = { arterial: 0, collector: 0, local: 0, pedestrian: 0 };
const widthHist: Record<string, number> = {
  '<=5': 0,
  '5-9': 0,
  '9-12': 0,
  '12-18': 0,
  '18-30.5': 0,
  '>30.5': 0,
};
let namedCount = 0;
const nameCounts = new Map<string, number>();

const corridorPatterns = [
  'ORR',
  'Bypass',
  'OMR|Rajiv Gandhi Salai',
  'GST|Grand Southern Trunk',
  'Poonamallee|Grand Western Trunk',
  'GNT|Grand Northern Trunk',
  'Mount-Poonamallee',
  'Pallavaram-Thoraipakkam',
  'ECR|East Coast Road',
  'Kamarajar Salai',
  'Arcot|NSK Salai',
  'Thiruvottiyur High',
  'Anna Salai|Mount Road',
  'NSC Bose',
  'Wall Tax',
  'Ranganathan',
  'Usman Road',
  'G.N. Chetty',
  'North Mada',
  'Santhome High',
  'Nungambakkam High',
  'Cathedral Road',
  'TTK Road',
  'Lattice Bridge',
  'Velachery Main',
  'Gandhi-Irwin',
  'Binny Road',
  'Spur Tank',
  'Vepery High',
  'Jawaharlal Nehru Salai',
  'Inner Ring Road',
];
const majorCorridorFound: Record<string, boolean> = {};
for (const pat of corridorPatterns) majorCorridorFound[pat] = false;
const corridorRegexes = corridorPatterns.map((pat) => {
  const safe =
    pat === 'ORR'
      ? /\bORR\b|Outer Ring Road/i
      : pat === 'Mount-Poonamallee'
        ? /Mount.{0,5}Poonamallee/i
        : pat === 'Pallavaram-Thoraipakkam'
          ? /Pallavaram.{0,5}Thoraipakkam|Radial Road/i
          : new RegExp(pat, 'i');
  return [pat, safe] as const;
});

for (const r of roads) {
  byClass[r.roadClass] = (byClass[r.roadClass] ?? 0) + 1;
  const w = r.widthMeters;
  if (w <= 5) widthHist['<=5']++;
  else if (w <= 9) widthHist['5-9']++;
  else if (w <= 12) widthHist['9-12']++;
  else if (w <= 18) widthHist['12-18']++;
  else if (w <= 30.5) widthHist['18-30.5']++;
  else widthHist['>30.5']++;
  if (r.name && r.name.trim().length > 0) {
    namedCount++;
    nameCounts.set(r.name, (nameCounts.get(r.name) ?? 0) + 1);
    for (const [pat, rx] of corridorRegexes) {
      if (!majorCorridorFound[pat] && rx.test(r.name)) {
        majorCorridorFound[pat] = true;
      }
    }
  }
}

const top40Names = Array.from(nameCounts.entries())
  .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  .slice(0, 40);

// Buildings
const bldLayer = parseMng1Binary(readBuf('buildings.bin'));
const buildings = decodeBuildingsLayer(bldLayer);
const levelsHist: Record<string, number> = {
  '1': 0,
  '2': 0,
  '3': 0,
  '4': 0,
  '5': 0,
  '6-10': 0,
  '11-15': 0,
  '16-25': 0,
  '26+': 0,
};
const heightHist: Record<string, number> = {
  '<=12': 0,
  '12-19.5': 0,
  '19.5-30': 0,
  '30-54': 0,
  '54-100': 0,
  '>100': 0,
};
let isCoreFlagTrue = 0;
for (const b of buildings) {
  if (b.isCore) isCoreFlagTrue++;
  const lv = b.levels;
  if (lv <= 1) levelsHist['1']++;
  else if (lv === 2) levelsHist['2']++;
  else if (lv === 3) levelsHist['3']++;
  else if (lv === 4) levelsHist['4']++;
  else if (lv === 5) levelsHist['5']++;
  else if (lv <= 10) levelsHist['6-10']++;
  else if (lv <= 15) levelsHist['11-15']++;
  else if (lv <= 25) levelsHist['16-25']++;
  else levelsHist['26+']++;

  const h = b.heightMeters;
  if (h <= 12) heightHist['<=12']++;
  else if (h <= 19.5) heightHist['12-19.5']++;
  else if (h <= 30) heightHist['19.5-30']++;
  else if (h <= 54) heightHist['30-54']++;
  else if (h <= 100) heightHist['54-100']++;
  else heightHist['>100']++;
}

// Water
const waterLayer = parseMng1Binary(readBuf('water.bin'));
const water = decodeWaterLayer(waterLayer);
const waterCounts: Record<string, number> = {};
const riverNamesSet = new Set<string>();
let hasCoastline = false;
for (const w of water) {
  waterCounts[w.kind] = (waterCounts[w.kind] ?? 0) + 1;
  if (w.kind === 'coastline') hasCoastline = true;
  if ((w.kind === 'river' || w.kind === 'canal') && w.name) riverNamesSet.add(w.name);
}

// Rail
const railLayer = parseMng1Binary(readBuf('rail.bin'));
const rail = decodeRailLayer(railLayer);
const tracksByRoute: Record<string, number> = {};
for (const t of rail.tracks) {
  tracksByRoute[t.route] = (tracksByRoute[t.route] ?? 0) + 1;
}
const stationNamesAll = rail.stations.map((s) => s.name);
const metroPhase1Check = [
  'Wimco Nagar',
  'Washermenpet',
  'Mannadi',
  'High Court',
  'Chennai Central',
  'Government Estate',
  'LIC',
  'Thousand Lights',
  'AG-DMS',
  'Teynampet',
  'Nandanam',
  'Saidapet',
  'Little Mount',
  'Guindy',
  'Alandur',
  'OTA',
  'Meenambakkam',
  'Airport',
  'Egmore',
  'Nehru Park',
  'Kilpauk',
  'Pachaiyappa',
  'Shenoy Nagar',
  'Anna Nagar East',
  'Anna Nagar Tower',
  'Thirumangalam',
  'Koyambedu',
  'CMBT',
  'Arumbakkam',
  'Vadapalani',
  'Ashok Nagar',
  'Ekkattuthangal',
  'St. Thomas Mount',
];
const railMetroMatches: string[] = [];
for (const kw of metroPhase1Check) {
  const low = kw.toLowerCase();
  if (stationNamesAll.some((sn) => sn.toLowerCase().includes(low))) {
    railMetroMatches.push(`${kw} (rail.bin)`);
  }
}

// Footpaths
const fpLayer = parseMng1Binary(readBuf('footpaths.bin'));
const footpaths = decodeFootpathsLayer(fpLayer);

// Landuse
const luLayer = parseMng1Binary(readBuf('landuse.bin'));
const landuse = decodeLanduseLayer(luLayer);
const luCounts: Record<string, number> = {};
for (const p of landuse.polygons) luCounts[p.kind] = (luCounts[p.kind] ?? 0) + 1;
const amenityHist: Record<string, number> = {};
for (const poi of landuse.pois) {
  const key = poi.amenity || 'unknown';
  amenityHist[key] = (amenityHist[key] ?? 0) + 1;
}

// Metro
const metroPath = path.join(GEO_DIR, 'metro.bin');
const metroPresent = fs.existsSync(metroPath);
let metroInfo: Record<string, unknown> = { filePresent: false };
const metroMatchesCombined = [...railMetroMatches];
if (metroPresent) {
  const metroLayer = parseMng1Binary(readBuf('metro.bin'));
  const decodedMetro = decodeMetroLayer(metroLayer);
  const mNames = decodedMetro.stations.map((s) => s.name);
  for (const kw of metroPhase1Check) {
    const low = kw.toLowerCase();
    if (mNames.some((sn) => sn.toLowerCase().includes(low))) {
      metroMatchesCombined.push(`${kw} (metro.bin)`);
    }
  }
  metroInfo = {
    filePresent: true,
    bytes: fs.statSync(metroPath).size,
    header: {
      layer: metroLayer.header.layer,
      wuPerMeter: metroLayer.header.wuPerMeter,
      originMeters: metroLayer.header.originMeters,
      coordsFloatCount: metroLayer.header.coordsFloatCount,
      metaIntCount: metroLayer.header.metaIntCount,
      lines: metroLayer.header.lines,
    },
    decodedLineCount: decodedMetro.lines.length,
    decodedStationEntries: decodedMetro.stations.length,
    first12MetaInts: Array.from(metroLayer.meta.slice(0, 12)),
  };
}

const out = {
  meta,
  files,
  roads: {
    count: roads.length,
    byClass,
    widthHistogramMeters: widthHist,
    namedCount,
    top40Names,
    majorCorridorFound,
  },
  buildings: {
    count: buildings.length,
    levelsHistogram: levelsHist,
    heightHistogramMeters: heightHist,
    isCoreFlagTrue,
  },
  water: {
    counts: waterCounts,
    hasCoastline,
    riverNames: Array.from(riverNamesSet).sort(),
  },
  rail: {
    header: {
      layer: railLayer.header.layer,
      wuPerMeter: railLayer.header.wuPerMeter,
      originMeters: railLayer.header.originMeters,
      coordsFloatCount: railLayer.header.coordsFloatCount,
      metaIntCount: railLayer.header.metaIntCount,
      counts: railLayer.header.counts,
    },
    first12MetaInts: Array.from(railLayer.meta.slice(0, 12)),
    tracksByRoute,
    stationCount: rail.stations.length,
    stationNamesAll,
    hasElevatedFlag: false,
    metroStationNamesPresent: metroMatchesCombined,
  },
  footpaths: {
    segmentCount: footpaths.length,
  },
  landuse: {
    counts: luCounts,
    poiCount: landuse.pois.length,
    amenityHistogram: amenityHist,
  },
  metro: metroInfo,
};

const outPath = path.join(ROOT, 'reports', 'audit_data', 'geo_layers.json');
fs.writeFileSync(outPath, JSON.stringify(out, null, 2), 'utf8');
console.log(`Wrote ${outPath} (${fs.statSync(outPath).size} bytes)`);
console.log(
  `Roads=${roads.length}, Buildings=${buildings.length}, Water=${water.length}, RailTracks=${rail.tracks.length}, RailStations=${rail.stations.length}, Footpaths=${footpaths.length}, LandusePolys=${landuse.polygons.length}, POIs=${landuse.pois.length}, MetroPresent=${metroPresent}`
);
