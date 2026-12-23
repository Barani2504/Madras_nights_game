import { describe, expect, it } from 'vitest';
import {
  CHENNAI_REGIONS,
  HOME_REGION_ID,
  buildZ0ToZ7BenchmarkPath,
  getRegionAtLatLon,
  getRegionForZone,
} from '../world/regions';
import {
  CHENNAI_SOFT_BARRIERS,
  createInitialUnlockedRegions,
  evaluateRegionAccess,
  unlockRegionsForCompletedChapters,
} from '../world/regionUnlocks';
import {
  CHENNAI_FAST_TRAVEL_NODES,
  computeFastTravelQuote,
  getAvailableFastTravelNodes,
} from '../world/fastTravel';
import { WorldQuadtree } from '../world/quadtreeStreaming';
import { chennaiLatLonToMacroWorld } from '../world/worldCoords';
import { CURRENT_SAVE_VERSION, migrateSaveState } from '../save';

describe('Stage 1 — Playable Regions, Soft Barriers, Fast Travel & Streaming Guard', () => {
  it('maps all 8 underlying zones (Z0..Z7) into 7 bilingual playable regions with normalized ambient profiles', () => {
    expect(CHENNAI_REGIONS.length).toBe(7);
    const coveredZones = new Set<number>();
    for (const r of CHENNAI_REGIONS) {
      expect(r.nameEn.trim().length).toBeGreaterThan(0);
      expect(r.nameTa.trim().length).toBeGreaterThan(0);
      expect(r.ambient.radioStations.length).toBeGreaterThanOrEqual(2);
      const mixSum =
        r.ambient.vehicleMix.car +
        r.ambient.vehicleMix.auto +
        r.ambient.vehicleMix.twoWheeler +
        r.ambient.vehicleMix.bus +
        r.ambient.vehicleMix.lorry;
      expect(mixSum).toBeCloseTo(1.0, 2);
      for (const z of r.zoneIds) coveredZones.add(z);
    }
    expect(coveredZones.size).toBe(8);
    expect(getRegionForZone(2).id).toBe(HOME_REGION_ID);
    expect(getRegionAtLatLon(13.0418, 80.2341).id).toBe('central_commerce');
    expect(getRegionAtLatLon(13.0955, 80.2835).id).toBe('harbour_george_town');
    expect(getRegionAtLatLon(12.9611, 80.2446).id).toBe('outer_corridor');
  });

  it('starts in Marina & Mylapore and enforces soft barriers until story unlock or cheat override', () => {
    const initial = createInitialUnlockedRegions();
    expect(initial).toEqual([HOME_REGION_ID]);

    const marinaPt = chennaiLatLonToMacroWorld(13.04995, 80.2824);
    expect(evaluateRegionAccess(marinaPt.x, marinaPt.z, initial, false).allowed).toBe(true);

    // T. Nagar is locked at game start with a bilingual soft-barrier notice
    const tNagarPt = chennaiLatLonToMacroWorld(13.0418, 80.2341);
    const lockedCheck = evaluateRegionAccess(tNagarPt.x, tNagarPt.z, initial, false);
    expect(lockedCheck.allowed).toBe(false);
    expect(lockedCheck.barrier).not.toBeNull();
    expect(lockedCheck.toastMessage).toBeTruthy();

    // Cheat override opens every barrier immediately
    expect(evaluateRegionAccess(tNagarPt.x, tNagarPt.z, initial, true).allowed).toBe(true);

    // Completing Chapter 1 unlocks T. Nagar & Anna Salai
    const afterCh1 = unlockRegionsForCompletedChapters(initial, ['ch1_coastal_break']);
    expect(afterCh1).toContain('central_commerce');
    expect(evaluateRegionAccess(tNagarPt.x, tNagarPt.z, afterCh1, false).allowed).toBe(true);

    // Verify Napier Bridge soft barrier exists for Harbour region
    expect(CHENNAI_SOFT_BARRIERS.some((b) => b.id === 'barrier_napier_bridge')).toBe(true);
  });

  it('gates Metro, CMBT, and Velachery MRTS fast-travel nodes strictly to 2026 Modern mode', () => {
    const allUnlocked = CHENNAI_REGIONS.map((r) => r.id);
    const nodes1987 = getAvailableFastTravelNodes('1987', allUnlocked);
    const nodes2026 = getAvailableFastTravelNodes('2026', allUnlocked);
    expect(nodes1987.some((n) => n.mode === 'metro')).toBe(false);
    expect(nodes1987.some((n) => n.id === 'ft_rail_velachery')).toBe(false);
    expect(nodes1987.some((n) => n.id === 'ft_bus_cmbt')).toBe(false);
    expect(nodes2026.some((n) => n.mode === 'metro')).toBe(true);
    expect(nodes2026.some((n) => n.id === 'ft_rail_velachery')).toBe(true);
    expect(nodes2026.some((n) => n.id === 'ft_bus_cmbt')).toBe(true);

    // Auto fare quote from Marina to Mylapore works with cash and rejects when broke
    const mylaporeAuto = CHENNAI_FAST_TRAVEL_NODES.find((n) => n.id === 'ft_auto_mylapore')!;
    const okQuote = computeFastTravelQuote(13.04995, 80.2824, mylaporeAuto, 200, '1987', ['marina_mylapore']);
    expect(okQuote.allowed).toBe(true);
    expect(okQuote.fareInr).toBeGreaterThanOrEqual(10);

    const brokeQuote = computeFastTravelQuote(13.04995, 80.2824, mylaporeAuto, 2, '1987', ['marina_mylapore']);
    expect(brokeQuote.allowed).toBe(false);

    // Airport available in both eras once outer_corridor is unlocked
    const airport = CHENNAI_FAST_TRAVEL_NODES.find((n) => n.id === 'ft_airport_maa')!;
    expect(computeFastTravelQuote(13.04995, 80.2824, airport, 500, '1987', allUnlocked).allowed).toBe(true);
  });

  it('streams WorldQuadtree cleanly across the full Z0 -> Z7 benchmark path and migrates save v3', () => {
    const path = buildZ0ToZ7BenchmarkPath(1.35);
    expect(path.length).toBe(8);
    expect(new Set(path.map((w) => w.zoneId)).size).toBe(8);

    const qt = new WorldQuadtree(-28_000, -32_000, 28_000, 32_000, 1.35, 6);
    for (const wp of path) {
      const plan = qt.evaluate(wp.x, wp.z);
      expect(plan.tier0.length + plan.tier1.length + plan.tier2.length + plan.tier3.length).toBeGreaterThan(0);
      expect(plan.tier0.length).toBeGreaterThan(0);
    }

    const migratedV2 = migrateSaveState({
      version: 2,
      cash: 500,
      completedMissionIds: [],
      currentMissionIndex: 0,
      unlockedWeapons: ['fists'],
      collectedReels: [],
      completedJumps: [],
      respect: 10,
      storedVehicles: ['rusty_sedan'],
      ownedOutfits: ['kai'],
      equippedOutfit: 'kai',
    });
    expect(migratedV2.version).toBe(CURRENT_SAVE_VERSION);
    expect(migratedV2.unlockedRegions).toEqual([HOME_REGION_ID]);
    expect(migratedV2.unlockAllRegionsCheat).toBe(false);
    expect(migratedV2.discoveredFastTravelIds?.length).toBeGreaterThanOrEqual(2);
  });
});
