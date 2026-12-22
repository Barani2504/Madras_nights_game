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

  it('has zero external runtime URLs in index.html', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    expect(html).not.toMatch(/https?:\/\/|googleapis|gstatic|unpkg|jsdelivr|cdnjs/i);
  });
});
