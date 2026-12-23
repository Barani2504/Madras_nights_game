import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const GEO_DIR = path.join(ROOT, 'public', 'geo');

describe('Offline Hygiene & Static Bundle Guards', () => {
  it('contains zero raw_osm_*.json files under public/geo/', () => {
    const entries = fs.readdirSync(GEO_DIR);
    const rawOsm = entries.filter((name) => name.startsWith('raw_osm_') && name.endsWith('.json'));
    expect(rawOsm).toEqual([]);
  });

  it('has zero external runtime URLs in index.html, src/index.css, and vite.config.ts', () => {
    for (const rel of ['index.html', 'src/index.css', 'vite.config.ts']) {
      const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      expect(content, `${rel} must not contain external CDN/font URLs`).not.toMatch(
        /https?:\/\/|googleapis|gstatic|unpkg|jsdelivr|cdnjs/i
      );
    }
  });

  it('ships offline fonts license docs and fallback textures under public/', () => {
    expect(fs.existsSync(path.join(ROOT, 'public', 'fonts', 'LICENSES.txt'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'public', 'fonts', 'README.md'))).toBe(true);
    for (const tex of ['neutral_albedo.png', 'neutral_normal.png', 'neutral_roughness.png']) {
      expect(fs.existsSync(path.join(ROOT, 'public', 'textures', 'fallback', tex))).toBe(true);
    }
  });
});
