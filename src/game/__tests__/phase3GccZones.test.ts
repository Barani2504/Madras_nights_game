import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  GCC_ZONE_PROFILES,
  type GccZoneDataset,
  gccZoneToLegacyZoneId,
  getGccZoneAtLatLon,
  setActiveGccZoneDataset,
} from '../world/gccZones';

const OFFICIAL_15_NAMES = [
  'Thiruvottiyur',
  'Manali',
  'Madhavaram',
  'Tondiarpet',
  'Royapuram',
  'Thiru-Vi-Ka Nagar',
  'Ambattur',
  'Anna Nagar',
  'Teynampet',
  'Kodambakkam',
  'Valasaravakkam',
  'Alandur',
  'Adyar',
  'Perungudi',
  'Sholinganallur',
];

function loadDataset(): GccZoneDataset {
  const fp = path.join(process.cwd(), 'public', 'geo', 'gcc_zones_15.json');
  return JSON.parse(fs.readFileSync(fp, 'utf-8')) as GccZoneDataset;
}

describe('Phase 3 — Official GCC 15 Zones, 200 Wards & Fringe Separation', () => {
  afterEach(() => {
    setActiveGccZoneDataset(null);
  });

  it('ships swappable gcc_zones_15.json with exact 15 official zones, 200 wards, and 20-zone status', () => {
    const ds = loadDataset();
    expect(ds.planStatus).toBe('in_force_15_zones_200_wards');
    expect(ds.proposed20ZonePlan).toBe('announced_not_yet_operational');
    expect(ds.zoneCount).toBe(15);
    expect(ds.wardCount).toBe(200);
    expect(ds.zones.map((z) => z.name)).toEqual(OFFICIAL_15_NAMES);
    const wardSum = ds.zones.reduce((s, z) => s + z.wards.length, 0);
    expect(wardSum).toBe(200);
    expect(ds.enclaves.some((e) => e.name.includes('St. Thomas Mount'))).toBe(true);
  });

  it('defines complete urban morphology profiles for all 15 official GCC zones', () => {
    const ds = loadDataset();
    for (const z of ds.zones) {
      const prof = GCC_ZONE_PROFILES[z.key];
      expect(prof, `missing profile for ${z.key}`).toBeDefined();
      expect(prof.officialName).toBe(z.name);
      expect(prof.plotSizeM[0]).toBeGreaterThan(0);
      expect(prof.plotSizeM[1]).toBeGreaterThan(prof.plotSizeM[0]);
      expect(prof.buildingTypes.length).toBeGreaterThan(0);
      expect(prof.typicalFloors[1]).toBeGreaterThanOrEqual(prof.typicalFloors[0]);
      expect(prof.vegetation.length).toBeGreaterThan(0);
      expect(prof.landmarks.length).toBeGreaterThan(0);
      expect(prof.source.length).toBeGreaterThan(10);
    }
  });

  it('maps real Chennai neighbourhoods to their official GCC zones and separates Fringe/enclaves', () => {
    const ds = loadDataset();
    setActiveGccZoneDataset(ds);

    const tNagar = getGccZoneAtLatLon(13.0418, 80.2341);
    expect(tNagar.isFringe).toBe(false);
    expect(tNagar.neighbourhood).toBe('T. Nagar');
    expect(['Kodambakkam', 'Teynampet']).toContain(tNagar.name);

    const georgeTown = getGccZoneAtLatLon(13.0955, 80.2835);
    expect(georgeTown.name).toBe('Royapuram');
    expect(georgeTown.neighbourhood).toBe('George Town');
    expect(georgeTown.ward).toBeGreaterThan(0);

    const mylapore = getGccZoneAtLatLon(13.0338, 80.2699);
    expect(mylapore.name).toBe('Teynampet');
    expect(mylapore.neighbourhood).toBe('Mylapore');

    const annaNagar = getGccZoneAtLatLon(13.085, 80.2101);
    expect(annaNagar.name).toBe('Anna Nagar');

    const ambattur = getGccZoneAtLatLon(13.1143, 80.1548);
    expect(ambattur.name).toBe('Ambattur');

    const sholinganallur = getGccZoneAtLatLon(12.901, 80.2279);
    expect(sholinganallur.name).toBe('Sholinganallur');

    const outside = getGccZoneAtLatLon(12.80, 80.05);
    expect(outside.isFringe).toBe(true);
    expect(outside.id).toBe(0);

    const mountEnc = getGccZoneAtLatLon(13.0056, 80.1933);
    expect(mountEnc.isFringe).toBe(true);
    expect(mountEnc.enclaveName).toContain('St. Thomas Mount');

    expect(gccZoneToLegacyZoneId(georgeTown.id)).toBe(1);
    expect(gccZoneToLegacyZoneId(annaNagar.id)).toBe(4);
    expect(gccZoneToLegacyZoneId(sholinganallur.id)).toBe(6);
  });

  it('supports hot-swapping a future 20-zone dataset without code changes', () => {
    const base = loadDataset();
    const mock20: GccZoneDataset = {
      ...base,
      planStatus: 'mock_20_zones',
      zoneCount: 20,
      zones: [
        ...base.zones,
        {
          ...base.zones[0],
          id: 16,
          roman: 'XVI',
          key: 'guindy_mock',
          name: 'Guindy (Mock 20Z)',
          wards: [{ ward: 201, lat: 13.0067, lon: 80.2206, densityWeight: 1.5 }],
        },
      ],
    };
    setActiveGccZoneDataset(mock20);
    const match = getGccZoneAtLatLon(13.0067, 80.2206);
    expect(match.id).toBe(16);
    expect(match.name).toBe('Guindy (Mock 20Z)');
  });
});
