import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computeRadarTransform,
  projectCorePointToRadar,
} from '../../components/Radar';
import { clampChennaiPanCenter } from '../../components/RealChennaiMap';
import {
  getShortWeaponLabel,
  pickWeaponIndexFromAngle,
} from '../../components/WeaponWheel';
import {
  CORE_TO_MACRO_SCALE,
  coreToMacroWorld,
  macroToCoreWorld,
} from '../render/chennaiMap2D';
import type { WeaponId } from '../types';

describe('Phase 1 Audit Fixes — Behavioral & Invariant Verification', () => {
  it('Radar uses ONE unified macroScale for canvas and SVG overlays with speed zoom across all 4 cardinal directions', () => {
    const foot = computeRadarTransform({
      is3d: true,
      chennaiOverview: false,
      inVehicle: false,
      vehicleSpeedKmh: 0,
      cameraYaw: -Math.PI / 2, // Facing North
    });
    const fast = computeRadarTransform({
      is3d: true,
      chennaiOverview: false,
      inVehicle: true,
      vehicleSpeedKmh: 110,
      cameraYaw: -Math.PI / 2,
    });
    const overview = computeRadarTransform({
      is3d: true,
      chennaiOverview: true,
      inVehicle: true,
      vehicleSpeedKmh: 100,
      cameraYaw: 0,
    });

    // Core scale MUST equal macroScale * CORE_TO_MACRO_SCALE (no 3.67x dual-scale drift)
    expect(foot.coreScale).toBeCloseTo(foot.macroScale * CORE_TO_MACRO_SCALE, 8);
    expect(fast.coreScale).toBeCloseTo(fast.macroScale * CORE_TO_MACRO_SCALE, 8);
    expect(overview.coreScale).toBeCloseTo(overview.macroScale * CORE_TO_MACRO_SCALE, 8);

    // Dynamic speed zoom zooms out smoothly for BOTH canvas and overlays
    expect(fast.macroScale).toBeLessThan(foot.macroScale);
    expect(overview.mapRotateDeg).toBe(0);

    // A point 100 macro units directly ahead of the player MUST project straight UP (x=0, y<0)
    // across ALL 4 cardinal directions (North, East, South, West)
    const center = { x: 7_350, z: 1_826 };
    const cardinals: Array<{ name: string; cameraYaw: number; dx: number; dz: number }> = [
      { name: 'North', cameraYaw: -Math.PI / 2, dx: 0, dz: -100 },
      { name: 'East', cameraYaw: 0, dx: 100, dz: 0 },
      { name: 'South', cameraYaw: Math.PI / 2, dx: 0, dz: 100 },
      { name: 'West', cameraYaw: Math.PI, dx: -100, dz: 0 },
    ];

    for (const c of cardinals) {
      const xf = computeRadarTransform({
        is3d: true,
        chennaiOverview: false,
        inVehicle: false,
        vehicleSpeedKmh: 0,
        cameraYaw: c.cameraYaw,
      });
      const aheadCore = macroToCoreWorld(center.x + c.dx, center.z + c.dz);
      const proj = projectCorePointToRadar(
        aheadCore.x,
        aheadCore.y,
        center.x,
        center.z,
        xf
      );
      expect(proj.x, `${c.name} ahead x`).toBeCloseTo(0, 4);
      expect(proj.y, `${c.name} ahead y`).toBeCloseTo(-100 * xf.macroScale, 4);
      expect(proj.distMacroWu, `${c.name} dist`).toBeCloseTo(100, 4);
    }

    // Roundtrip coreToMacroWorld <-> macroToCoreWorld precision
    const rt = coreToMacroWorld(
      macroToCoreWorld(7_571, 1_826).x,
      macroToCoreWorld(7_571, 1_826).y
    );
    expect(rt.x).toBeCloseTo(7_571, 4);
    expect(rt.z).toBeCloseTo(1_826, 4);
  });

  it('RealChennaiMap clamps panning cleanly inside Greater Chennai bounds plus coastal margin', () => {
    const bounds = {
      minX: -12_000,
      maxX: 12_000,
      minZ: -20_000,
      maxZ: 20_000,
      width: 24_000,
      height: 40_000,
    };
    expect(clampChennaiPanCenter(99_999, -99_999, bounds, 4_000)).toEqual({
      cx: 16_000,
      cz: -24_000,
    });
    expect(clampChennaiPanCenter(1_234, -5_678, bounds, 4_000)).toEqual({
      cx: 1_234,
      cz: -5_678,
    });
  });

  it('WeaponWheel provides unique short labels and accurate angle-to-slot selection with deadzone', () => {
    const allWeapons: WeaponId[] = [
      'fists',
      'pipe',
      'pistol',
      'smg',
      'shotgun',
      'molotov',
      'grenade',
    ];
    const labels = allWeapons.map((w) => getShortWeaponLabel(w));
    expect(new Set(labels).size).toBe(allWeapons.length);

    // Deadzone returns -1
    expect(pickWeaponIndexFromAngle(5, 5, 4, 22)).toBe(-1);
    // 12 o'clock -> slot 0, 3 o'clock -> slot 1, 6 o'clock -> slot 2, 9 o'clock -> slot 3
    expect(pickWeaponIndexFromAngle(0, -100, 4)).toBe(0);
    expect(pickWeaponIndexFromAngle(100, 0, 4)).toBe(1);
    expect(pickWeaponIndexFromAngle(0, 100, 4)).toBe(2);
    expect(pickWeaponIndexFromAngle(-100, 0, 4)).toBe(3);
  });

  it('Workbox GLB cache budget holds >= 160 entries so all custom & core GLBs stay cached offline', () => {
    const viteCfg = fs.readFileSync(path.join(process.cwd(), 'vite.config.ts'), 'utf8');
    const match = viteCfg.match(/cacheName:\s*'marina-3d-models'[\s\S]*?maxEntries:\s*(\d+)/);
    expect(match).not.toBeNull();
    const maxEntries = Number(match?.[1] ?? 0);
    expect(maxEntries).toBeGreaterThanOrEqual(240);
  });

  it('ErrorBoundary Safe Mode clears graphicsEffects overrides, Radar renders Real Chennai blips, and CutsceneOverlay uses stable listeners', () => {
    const eb = fs.readFileSync(path.join(process.cwd(), 'src/components/ErrorBoundary.tsx'), 'utf8');
    expect(eb).toContain('graphicsEffects: {}');

    const radar = fs.readFileSync(path.join(process.cwd(), 'src/components/Radar.tsx'), 'utf8');
    expect(radar).not.toContain('!realChennaiActive &&');
    expect(radar).toContain("b.kind === 'vehicle'");

    const cutscene = fs.readFileSync(
      path.join(process.cwd(), 'src/components/CutsceneOverlay.tsx'),
      'utf8'
    );
    expect(cutscene).toContain("window.addEventListener('keydown', onKey);");
    expect(cutscene).toContain('}, []);');

    const tc = fs.readFileSync(path.join(process.cwd(), 'src/components/TouchControls.tsx'), 'utf8');
    expect(tc).toContain('[inVehicle]');
    expect(tc).toContain('releaseAllRef.current()');

    const geoRen = fs.readFileSync(
      path.join(process.cwd(), 'src/game/render/chennaiGeoRenderer.ts'),
      'utf8'
    );
    expect(geoRen).toContain('laneOffsetWu: -dir *');
  });

  it('Consistent Contemporary Greater Chennai identity across HTML, PWA manifest, metadata, and LoadingScreen', () => {
    const html = fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8');
    const meta = fs.readFileSync(path.join(process.cwd(), 'metadata.json'), 'utf8');
    const viteCfg = fs.readFileSync(path.join(process.cwd(), 'vite.config.ts'), 'utf8');
    const loading = fs.readFileSync(
      path.join(process.cwd(), 'src/components/LoadingScreen.tsx'),
      'utf8'
    );
    const bench = fs.readFileSync(
      path.join(process.cwd(), 'src/components/BenchmarkOverlay.tsx'),
      'utf8'
    );
    expect(html).not.toContain('1987 Madras');
    expect(meta).not.toContain('1987 Madras');
    expect(viteCfg).not.toContain('1987 Madras');
    expect(loading).not.toContain('1987');
    expect(bench).not.toContain('stage1_screenshot_harness');
    expect(bench).not.toContain('stage1_artifact_fixes');
  });
});
