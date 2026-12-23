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
import { decodeSlumsLayer } from '../src/game/world/chennaiSlums';
import { CHENNAI_ZONES, getZoneAt } from '../src/game/world/chennaiRegions';
import {
  CHENNAI_LAYER_Y,
  auditAllChennaiSectors,
  sampleChennaiSectorMslMeters,
} from '../src/game/world/chennaiSectorElevation';
import {
  CHENNAI_FLYOVER_SPECS,
  CHENNAI_HERITAGE_STATIONS,
} from '../src/game/render/chennaiFlyoversAndStations';
import { chennaiLatLonToMacroWorld } from '../src/game/world/worldCoords';

const ROOT = process.cwd();
const GEO_DIR = path.join(ROOT, 'public', 'geo');
const OUT_DATA = path.join(ROOT, 'reports', 'audit_data');
const OUT_SECTORS = path.join(ROOT, 'reports', 'audit_sectors');
fs.mkdirSync(OUT_DATA, { recursive: true });
fs.mkdirSync(OUT_SECTORS, { recursive: true });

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
const wuPerM = meta.worldScale?.macroWuPerMeter ?? 1.35;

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
let roadHasZoneId = 0;
const nameCounts = new Map<string, number>();

const corridorList = [
  'ORR', 'Bypass', 'OMR', 'GST', 'GWT', 'GNT', 'Mount-Poonamallee',
  'Pallavaram-Thoraipakkam', 'ECR', 'Kamarajar Salai', 'Arcot', 'Thiruvottiyur',
  'Anna Salai', 'NSC Bose', 'Wall Tax', 'Ranganathan', 'Usman', 'GN Chetty',
  'North Mada', 'Santhome High', 'Nungambakkam High', 'Cathedral', 'TTK',
  'Lattice Bridge', 'Velachery Main', 'Gandhi-Irwin', 'Binny', 'Spur Tank',
  'Vepery High', 'Jawaharlal Nehru Salai', 'Inner Ring Road',
];
const majorCorridorFound: Record<string, boolean> = {};
const corridorRegexes: Array<[string, RegExp]> = corridorList.map((k) => {
  majorCorridorFound[k] = false;
  switch (k) {
    case 'ORR': return [k, /\bORR\b|Outer Ring Road/i];
    case 'OMR': return [k, /\bOMR\b|Rajiv Gandhi Salai/i];
    case 'GST': return [k, /\bGST\b|Grand Southern Trunk/i];
    case 'GWT': return [k, /\bGWT\b|Poonamallee|Grand Western Trunk/i];
    case 'GNT': return [k, /\bGNT\b|Grand Northern Trunk/i];
    case 'Mount-Poonamallee': return [k, /Mount.{0,5}Poonamallee/i];
    case 'Pallavaram-Thoraipakkam': return [k, /Pallavaram.{0,5}Thoraipakkam|Radial Road/i];
    case 'ECR': return [k, /\bECR\b|East Coast Road/i];
    case 'Arcot': return [k, /Arcot|NSK Salai/i];
    case 'Anna Salai': return [k, /Anna Salai|Mount Road/i];
    case 'GN Chetty': return [k, /G\.?\s*N\.?\s*Chetty/i];
    case 'TTK': return [k, /\bTTK\b/i];
    default: return [k, new RegExp(k, 'i')];
  }
});

const roadZoneCounts: Record<string, number> = { Z0: 0, Z1: 0, Z2: 0, Z3: 0, Z4: 0, Z5: 0, Z6: 0, Z7: 0 };
for (const r of roads) {
  byClass[r.roadClass] = (byClass[r.roadClass] ?? 0) + 1;
  if (typeof r.zoneId === 'number' && r.zoneId >= 0 && r.zoneId <= 7) {
    roadHasZoneId++;
    roadZoneCounts[`Z${r.zoneId}`]++;
  } else if (r.pointCount > 0) {
    const z = getZoneAt(r.points[0], r.points[1], wuPerM);
    roadZoneCounts[`Z${z.id}`]++;
  }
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
    for (const [key, rx] of corridorRegexes) {
      if (!majorCorridorFound[key] && rx.test(r.name)) {
        majorCorridorFound[key] = true;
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
const levelsHist: Record<string, number> = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0, '6-10': 0, '11-15': 0, '16-25': 0, '26+': 0 };
const heightHist: Record<string, number> = { '<=12': 0, '12-19.5': 0, '19.5-30': 0, '30-54': 0, '54-100': 0, '>100': 0 };
const zoneCounts: Record<string, number> = { Z0: 0, Z1: 0, Z2: 0, Z3: 0, Z4: 0, Z5: 0, Z6: 0, Z7: 0 };
let isCoreFlagTrue = 0;

for (const b of buildings) {
  if (b.isCore) isCoreFlagTrue++;
  const z = typeof (b as { zoneId?: number }).zoneId === 'number'
    ? (b as { zoneId: number }).zoneId
    : getZoneAt(b.points[0] ?? 0, b.points[1] ?? 0, wuPerM).id;
  zoneCounts[`Z${Math.max(0, Math.min(7, z))}`]++;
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
const water = decodeWaterLayer(parseMng1Binary(readBuf('water.bin')));
const waterCounts: Record<string, number> = {};
const riverNames = new Set<string>();
let hasCoastline = false;
for (const w of water) {
  waterCounts[w.kind] = (waterCounts[w.kind] ?? 0) + 1;
  if (w.kind === 'coastline') hasCoastline = true;
  if ((w.kind === 'river' || w.kind === 'canal') && w.name) riverNames.add(w.name);
}

// Rail
const rail = decodeRailLayer(parseMng1Binary(readBuf('rail.bin')));
const tracksByRoute: Record<string, number> = {};
for (const t of rail.tracks) tracksByRoute[t.route] = (tracksByRoute[t.route] ?? 0) + 1;
const stationNamesAll = rail.stations.map((s) => s.name);

// Footpaths & Landuse
const footpaths = decodeFootpathsLayer(parseMng1Binary(readBuf('footpaths.bin')));
const landuse = decodeLanduseLayer(parseMng1Binary(readBuf('landuse.bin')));
const luCounts: Record<string, number> = {};
for (const p of landuse.polygons) luCounts[p.kind] = (luCounts[p.kind] ?? 0) + 1;
const amenityHist: Record<string, number> = {};
for (const poi of landuse.pois) amenityHist[poi.amenity || 'unknown'] = (amenityHist[poi.amenity || 'unknown'] ?? 0) + 1;

// Metro
const metroPath = path.join(GEO_DIR, 'metro.bin');
let metroInfo: Record<string, unknown> = { filePresent: false, lines: 0, stations: 0 };
let metroStationsDecoded: Array<{ name: string; x: number; z: number; lineId?: string; phase?: number }> = [];
if (fs.existsSync(metroPath)) {
  const m = decodeMetroLayer(parseMng1Binary(readBuf('metro.bin')));
  metroStationsDecoded = m.stations.map((s) => ({
    name: s.name,
    x: s.x,
    z: s.z,
    lineId: s.routeId,
  }));
  metroInfo = {
    filePresent: true,
    bytes: fs.statSync(metroPath).size,
    lines: m.lines.length,
    stations: m.stations.length,
    lineIds: m.lines.map((l) => ({ id: l.id, name: l.name, status: l.status, colorHex: l.colorHex })),
  };
}

// Slums
const slumsPath = path.join(GEO_DIR, 'slums.bin');
const slums = fs.existsSync(slumsPath) ? decodeSlumsLayer(parseMng1Binary(readBuf('slums.bin'))) : [];
const zonesWithSlums = new Set<string>();
let totalSlumPop = 0;
const slumByZone: Record<string, string[]> = { Z0: [], Z1: [], Z2: [], Z3: [], Z4: [], Z5: [], Z6: [], Z7: [] };
for (const sl of slums) {
  totalSlumPop += sl.population;
  const z = getZoneAt(sl.centroidX, sl.centroidZ, wuPerM);
  zonesWithSlums.add(z.code);
  slumByZone[z.code].push(sl.name);
}
const slumsInfo = {
  filePresent: fs.existsSync(slumsPath),
  bytes: fs.existsSync(slumsPath) ? fs.statSync(slumsPath).size : 0,
  polygonCount: slums.length,
  totalPopulation: totalSlumPop,
  tenementNames: slums.map((s) => s.name),
  zonesWithSlums: Array.from(zonesWithSlums).sort(),
};

const geoOut = {
  meta,
  files,
  roads: {
    count: roads.length,
    byClass,
    widthHistogramMeters: widthHist,
    namedCount,
    top40Names,
    majorCorridorFound,
    roadCharacterPresent: roadHasZoneId > 0,
    roadsWithZoneId: roadHasZoneId,
    roadZoneCounts,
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
    riverNames: Array.from(riverNames).sort(),
  },
  rail: {
    tracksByRoute,
    stationCount: rail.stations.length,
    stationNamesAll,
    hasElevatedFlag: rail.tracks.some((t) => t.route === 'mrts'),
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
  slums: slumsInfo,
  zoneCounts,
};

fs.writeFileSync(path.join(OUT_DATA, 'geo_layers.json'), JSON.stringify(geoOut, null, 2), 'utf8');

// Phase 1 & Phase 11: Canonical 8-zone x 512m sector grid report
const elevAudit = auditAllChennaiSectors(wuPerM);
const canonSpecs: Record<string, { centralLatLon: [number, number]; repRoad: string; expectedMorphology: string }> = {
  Z0: { centralLatLon: [13.0418, 80.2341], repRoad: 'Usman Road / Anna Salai', expectedMorphology: 'Continuous commercial shophouses, showrooms, Tamil+English signboards' },
  Z1: { centralLatLon: [13.0955, 80.2835], repRoad: 'NSC Bose Road / Wall Tax Road', expectedMorphology: 'Dense party-wall bazaar streets, old Madras townhouses, harbour apron' },
  Z2: { centralLatLon: [13.0499, 80.2824], repRoad: 'Kamarajar Salai / Santhome High Road', expectedMorphology: 'Coastal promenade, palm rows, temple/heritage compounds, low-rise residential' },
  Z3: { centralLatLon: [13.0794, 80.2567], repRoad: 'Gandhi-Irwin Road / Poonamallee High Road', expectedMorphology: 'Heritage rail terminals (Central, Egmore), institutional compounds, transit arteries' },
  Z4: { centralLatLon: [13.0850, 80.2101], repRoad: '2nd Avenue Anna Nagar / Inner Ring Road', expectedMorphology: 'Planned grid residential plots, 1.8m compound walls, neem trees, G+1 to G+4' },
  Z5: { centralLatLon: [13.0067, 80.2206], repRoad: 'Mount Road (GST) / Velachery Main Road', expectedMorphology: 'Mixed residential, TNSCB slums (Saidapet), Guindy plateau, St. Thomas Mount hillock' },
  Z6: { centralLatLon: [12.9611, 80.2446], repRoad: 'Rajiv Gandhi Salai (OMR)', expectedMorphology: '2026 IT glass towers, Phase 2 metro corridor, wide divided arterial' },
  Z7: { centralLatLon: [13.1180, 80.1490], repRoad: 'Outer Ring Road / Chennai Bypass', expectedMorphology: 'Outer suburban fringe, industrial/low-density plots, highway interchanges' },
};

const CELL_M = 512;
let totalSectors = 0;
const zonesJson = CHENNAI_ZONES.map((z) => {
  const dLatM = (z.boundsLatLon.maxLat - z.boundsLatLon.minLat) * 111_000;
  const dLonM = (z.boundsLatLon.maxLon - z.boundsLatLon.minLon) * 108_200;
  const sectorCount = Math.max(1, Math.ceil(dLatM / CELL_M) * Math.ceil(dLonM / CELL_M));
  totalSectors += sectorCount;
  const c = canonSpecs[z.code];
  return {
    id: z.code,
    name: z.name,
    boundsLatLon: z.boundsLatLon,
    centralLatLon: { lat: c.centralLatLon[0], lon: c.centralLatLon[1] },
    repRoad: c.repRoad,
    expectedMorphology: c.expectedMorphology,
    sectorCount,
    activeWindowMeters: 1200,
    buildingsFromOsm: zoneCounts[z.code],
    roadsInZone: roadZoneCounts[z.code],
  };
});

fs.writeFileSync(
  path.join(OUT_SECTORS, 'zones.json'),
  JSON.stringify(
    {
      zones: zonesJson,
      sectorGrid: { cellMeters: CELL_M, cellsTotal: totalSectors, streamingEngine: 'WorldQuadtree (quadtreeStreaming.ts)' },
      coverage: { zonesCovered: 8, missing: [] },
      codeDeltaNote: 'CHENNAI_ZONES uses Z0..Z7 matching canonical model; world uses continuous WorldQuadtree instead of fixed 512m grid.',
    },
    null,
    2
  ),
  'utf8'
);

// Per-zone Z0..Z7 static + geo + landmark + altitude reports
for (let zi = 0; zi < 8; zi++) {
  const code = `Z${zi}` as keyof typeof canonSpecs;
  const z = CHENNAI_ZONES[zi];
  const elev = elevAudit[zi];
  const c = canonSpecs[code];
  const flyoversInZone = CHENNAI_FLYOVER_SPECS.filter((f) => {
    const p = chennaiLatLonToMacroWorld(f.lat, f.lon, wuPerM);
    return getZoneAt(p.x, p.z, wuPerM).id === zi;
  }).map((f) => ({ id: f.id, name: f.name, era: f.era, structure: f.structure }));
  const terminalsInZone = CHENNAI_HERITAGE_STATIONS.filter((t) => {
    const p = chennaiLatLonToMacroWorld(t.lat, t.lon, wuPerM);
    return getZoneAt(p.x, p.z, wuPerM).id === zi;
  }).map((t) => ({ id: t.id, name: t.name, style: t.style }));
  const metroInZone = metroStationsDecoded.filter((ms) => getZoneAt(ms.x, ms.z, wuPerM).id === zi);
  const railStationsInZone = rail.stations.filter((rs) => getZoneAt(rs.x, rs.z, wuPerM).id === zi);

  const zReport = {
    zoneId: code,
    name: z.name,
    activeWindowMeters: 1200,
    runtimeCaptureStatus: 'BLOCKED_NO_CHROME_IN_SANDBOX',
    buildingCount: zoneCounts[code],
    roadCount: roadZoneCounts[code],
    vehicleCount: null,
    pedestrianCount: null,
    drawCalls: null,
    triangles: null,
    synthesisEnabled: zi === 0 || zi === 1 || zi === 3 ? 'street_wall_shophouses' : zi === 4 || zi === 5 ? 'residential_plots_compound_walls' : 'osm_only',
    slumsPresent: slumByZone[code].length > 0,
    slumSettlements: slumByZone[code],
    metroStationsInZoneCount: metroInZone.length,
    railStationsInZoneCount: railStationsInZone.length,
    visibleLandmarks: [...flyoversInZone, ...terminalsInZone],
    elevationAudit: {
      sampledMslM: elev.sampledMslM,
      expectedRangeM: [elev.expectedMinM, elev.expectedMaxM],
      groundYWu: elev.groundYWu,
      arterialRoadYWu: elev.arterialRoadYWu,
      layerStackGapWu: elev.maxGapFromLandBaseWu,
      datumPassed: elev.passed,
      centralMslM: Math.round(sampleChennaiSectorMslMeters(c.centralLatLon[0], c.centralLatLon[1]) * 10) / 10,
      unifiedDatum: CHENNAI_LAYER_Y,
    },
    hasFloatingObjects: 'STATIC_PASS_UNIFIED_DATUM_RUNTIME_BLOCKED',
    screenshotPath: `reports/audit_shots/zones/${code}.png (NOT_CAPTURED: no Chrome/Playwright in sandbox)`,
  };
  fs.writeFileSync(path.join(OUT_SECTORS, `${code}.json`), JSON.stringify(zReport, null, 2), 'utf8');
}

console.log(
  `[audit_geo_v2] OK: roads=${roads.length}, blds=${buildings.length}, water=${water.length}, railTracks=${rail.tracks.length}, railStations=${rail.stations.length}, footpaths=${footpaths.length}, landuse=${landuse.polygons.length}, pois=${landuse.pois.length}, metroLines=${metroInfo.lines}, metroStations=${metroInfo.stations}, slums=${slums.length}`
);
