import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CHENNAI_BUILDING_GLB_POOL,
  CHENNAI_ZIP_BUS_GLB_IDS,
  CHENNAI_ZIP_LANDMARK_SLOTS,
} from '../render/chennaiCustomModels';

const ROOT = process.cwd();
const PUBLIC_DIR = path.join(ROOT, 'public');
const MANIFEST_PATH = path.join(PUBLIC_DIR, 'models', 'custom_manifest.json');

interface ManifestAsset {
  id: string;
  url: string;
  scale: number;
  trianglesLod0: number;
  bytesLod0?: number;
  sha256: string;
  available: boolean;
  dimensionsMeters: { width: number; height: number; length: number };
}

const EXPECTED_ZIP_IDS = [
  'veh_tn_setc_bus',
  'veh_city_bus',
  'veh_mtc_coach_alt',
  'env_harbour_steamer',
  'env_chennai_water_tank',
  'env_old_bazaar_1',
  'env_old_bazaar_2',
  'env_city_apartment',
  'env_melodia_hotel',
  'env_omr_tower',
  'env_heritage_block_03',
  'env_metro_tunnel',
  'char_tommy_hero',
] as const;

describe('Converted Zip 3D Models & Real Chennai Map Integration', () => {
  it('registers all 13 converted zip GLBs with valid headers, SHA-256 checksums, and sane sizes', () => {
    const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8')) as {
      assets: Record<string, ManifestAsset>;
    };

    for (const id of EXPECTED_ZIP_IDS) {
      const entry = manifest.assets[id];
      expect(entry, `missing manifest entry for ${id}`).toBeDefined();
      expect(entry.available).toBe(true);
      expect(entry.scale).toBe(13.5);
      expect(entry.trianglesLod0).toBeGreaterThan(1000);

      const glbPath = path.join(PUBLIC_DIR, entry.url.replace(/^\//, ''));
      expect(fs.existsSync(glbPath), `missing GLB file ${glbPath}`).toBe(true);
      const buf = fs.readFileSync(glbPath);
      expect(buf.subarray(0, 4).toString('ascii')).toBe('glTF');
      expect(buf.length).toBeLessThan(5 * 1024 * 1024);
      const sha = crypto.createHash('sha256').update(buf).digest('hex');
      expect(sha).toBe(entry.sha256);
    }

    // Verify veh_city_bus shadow plane was stripped for clean bus proportions
    const cityBus = manifest.assets.veh_city_bus.dimensionsMeters;
    expect(cityBus.width).toBeLessThan(3.5);
    expect(cityBus.height).toBeGreaterThan(2.4);
    expect(cityBus.length).toBeCloseTo(11.2, 1);
  });

  it('places every converted zip asset inside real Greater Chennai bounds with era gating', () => {
    const placedIds = new Set(CHENNAI_ZIP_LANDMARK_SLOTS.map((s) => s.assetId));
    for (const id of EXPECTED_ZIP_IDS) {
      expect(placedIds.has(id), `expected ${id} to be placed in CHENNAI_ZIP_LANDMARK_SLOTS`).toBe(true);
    }
    for (const id of CHENNAI_ZIP_BUS_GLB_IDS) {
      expect(placedIds.has(id)).toBe(true);
    }
    for (const bld of [
      'env_old_bazaar_1',
      'env_old_bazaar_2',
      'env_city_apartment',
      'env_heritage_block_03',
      'env_chennai_water_tank',
    ]) {
      expect(CHENNAI_BUILDING_GLB_POOL).toContain(bld);
    }

    for (const slot of CHENNAI_ZIP_LANDMARK_SLOTS) {
      expect(slot.lat).toBeGreaterThanOrEqual(12.8);
      expect(slot.lat).toBeLessThanOrEqual(13.25);
      expect(slot.lon).toBeGreaterThanOrEqual(80.05);
      expect(slot.lon).toBeLessThanOrEqual(80.35);
      if (slot.assetId === 'env_omr_tower' || slot.assetId === 'env_metro_tunnel') {
        expect(slot.era).toBe('2026');
      }
      if (slot.assetId === 'env_harbour_steamer') {
        expect(slot.onWater).toBe(true);
      }
    }
  });
});
