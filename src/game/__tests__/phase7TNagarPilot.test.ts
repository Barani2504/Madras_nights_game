import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  TNAGAR_DISTRICT_VEHICLES,
  TNAGAR_PILOT_CENTER,
  TNAGAR_PILOT_HOTSPOTS,
  buildTNagarMeasurementRows,
} from '../world/tnagarPilot';
import { getGccZoneAtLatLon, setActiveGccZoneDataset, type GccZoneDataset } from '../world/gccZones';
import { VEHICLE_SPECS } from '../world/vehicleSpecs';

describe('Phase 7 — T. Nagar Pilot Area Infrastructure & Measurements', () => {
  it('anchors T. Nagar inside official GCC Zone X Kodambakkam (Ward 136)', () => {
    const ds = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), 'public', 'geo', 'gcc_zones_15.json'), 'utf-8')
    ) as GccZoneDataset;
    setActiveGccZoneDataset(ds);
    try {
      const m = getGccZoneAtLatLon(TNAGAR_PILOT_CENTER.lat, TNAGAR_PILOT_CENTER.lon);
      expect(m.isFringe).toBe(false);
      expect(m.neighbourhood).toBe('T. Nagar');
      expect(m.name).toBe('Kodambakkam');
      expect(m.ward).toBe(136);
    } finally {
      setActiveGccZoneDataset(null);
    }
  });

  it('includes all GTA-style pilot infrastructure hotspots with original fictional names', () => {
    const kinds = new Set(TNAGAR_PILOT_HOTSPOTS.map((h) => h.kind));
    expect(kinds.has('safehouse')).toBe(true);
    expect(kinds.has('garage')).toBe(true);
    expect(kinds.has('fuel_repair')).toBe(true);
    expect(kinds.has('enterable_landmark')).toBe(true);
    expect(kinds.has('tea_stall')).toBe(true);
    expect(kinds.has('mission_start')).toBe(true);
    expect(kinds.has('fast_travel')).toBe(true);

    for (const h of TNAGAR_PILOT_HOTSPOTS) {
      expect(h.label.length).toBeGreaterThan(3);
      expect(h.tamilLabel.length).toBeGreaterThan(2);
      expect(h.lat).toBeGreaterThan(13.03);
      expect(h.lat).toBeLessThan(13.06);
      expect(h.lon).toBeGreaterThan(80.22);
      expect(h.lon).toBeLessThan(80.25);
    }
  });

  it('assigns district-suited vehicles and keeps all pilot measurements within 10% tolerance', () => {
    expect(TNAGAR_DISTRICT_VEHICLES).toContain('auto_rickshaw');
    expect(TNAGAR_DISTRICT_VEHICLES).toContain('scooter');
    expect(TNAGAR_DISTRICT_VEHICLES).not.toContain('porsche_992');
    for (const id of TNAGAR_DISTRICT_VEHICLES) {
      expect(VEHICLE_SPECS[id].driveSide).toBe('LHT');
    }

    const rows = buildTNagarMeasurementRows();
    expect(rows.length).toBeGreaterThanOrEqual(7);
    expect(rows.every((r) => r.withinTolerance)).toBe(true);
  });
});
