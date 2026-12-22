import { describe, it, expect } from 'vitest';
import { MarinaEngine } from '../engine';
import { CHENNAI_DISTRICTS } from '../worldData';
import { chennaiLatLonToMacroWorld } from '../world/worldCoords';

describe('BOOT GATE — default world is real Chennai', () => {
  it('engine defaults to real Chennai and spawns at Marina Beach', async () => {
    const engine = await MarinaEngine.bootForTest();
    const expected = chennaiLatLonToMacroWorld(13.0499526, 80.2824026);
    // player within 150 m of Marina Beach (203 wu @ 1.35 wu/m)
    expect(Math.hypot(engine.playerX - expected.x, engine.playerZ - expected.z)).toBeLessThan(210);
  });

  it('CHENNAI_DISTRICTS has 15 entries, none are the old invented ids', () => {
    expect(CHENNAI_DISTRICTS.length).toBe(15);
    const old = ['harbour_row', 'old_town', 'film_street', 'marina_hills'];
    for (const d of CHENNAI_DISTRICTS) {
      expect(old).not.toContain(d.id);
    }
  });

  it('no runtime module imports mapLoader', async () => {
    const fs = await import('node:fs');
    const files = [
      'src/game/engine.ts',
      'src/game/worldData.ts',
      'src/game/render/threeRenderer.ts',
    ];
    for (const f of files) {
      const src = fs.readFileSync(f, 'utf8');
      expect(src).not.toMatch(/loadMarinaMap/);
      expect(src).not.toMatch(/migrateMarinaMapData/);
      expect(src).not.toMatch(/cityGenerator/);
    }
  });

  it('no runtime module references ?map=chennai or chennaiMacroMode', async () => {
    const fs = await import('node:fs');
    const files = [
      'src/game/engine.ts',
      'src/game/render/threeRenderer.ts',
      'src/App.tsx',
    ];
    for (const f of files) {
      const src = fs.readFileSync(f, 'utf8');
      expect(src).not.toMatch(/chennaiMacroMode/);
      expect(src).not.toMatch(/\?map=chennai/);
    }
  });
});
