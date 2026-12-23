import { describe, expect, it } from 'vitest';
import { MarinaEngine } from '../engine';
import { chennaiLatLonToMacroWorld } from '../world/worldCoords';

describe('Stage 6 — Runtime Engine & UI Wiring for Stages 1–5 Systems', () => {
  it('wires QA cheats, gym/food, properties, fast travel, soft barriers, and campaign pinning', async () => {
    const engine = await MarinaEngine.bootForTest();

    // Soft barrier blocks T. Nagar initially
    const tNagar = chennaiLatLonToMacroWorld(13.0418, 80.2341);
    expect(engine.checkRegionBarrierAt(tNagar.x, tNagar.z).allowed).toBe(false);

    // KNGT cheat unlocks all regions immediately
    expect(engine.applyQaCheat('unlock_all_regions')).toBe(true);
    expect(engine.checkRegionBarrierAt(tNagar.x, tNagar.z).allowed).toBe(true);

    // Gym & food mutate RPG stats and cash cleanly
    const before = engine.getPlayerStats();
    const afterGym = engine.doGymActivity('treadmill');
    expect(afterGym.fitness).toBeGreaterThan(before.fitness);
    expect(afterGym.stamina).toBeGreaterThan(before.stamina);
    expect(engine.buyFoodMeal('filter_coffee')).toBe(true);

    // TYPU maxes all 6 stats
    expect(engine.applyQaCheat('max_stats')).toBe(true);
    expect(engine.getPlayerStats().drivingSkill).toBe(100);
    expect(engine.getPlayerStats().respect).toBe(100);

    // Fast-travel options reflect 1987 vs 2026 period gating
    const opts1987 = engine.getFastTravelOptions();
    expect(opts1987.some((o) => o.node.mode === 'metro')).toBe(false);
    expect(engine.applyQaCheat('toggle_period')).toBe(true);

    // Campaign pinning resolves Kapaleeshwarar Temple cleanly
    expect(engine.pinCampaignMission('c1_m02')).toBe(true);
  });
});
