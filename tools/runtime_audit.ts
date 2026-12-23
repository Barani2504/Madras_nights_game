#!/usr/bin/env tsx
/**
 * tools/runtime_audit.ts — Playwright Runtime Audit Runner for Marina Nights (?audit=1)
 *
 * Usage:
 *   npx tsx tools/runtime_audit.ts --url http://localhost:4173 --out reports/runtime_audit
 *
 * Boots `?audit=1`, teleports to all 8 Chennai zone centres (Z0..Z7) + 3 hero landmarks,
 * captures PNG screenshots, records drawCalls, triangles, avg/p95 frame ms, and fails loudly
 * (non-zero exit code) on any console error, page error, or external network request.
 *
 * Note: Playwright is not installed in the offline build sandbox. Install locally once via:
 *   npm i -D playwright && npx playwright install chromium
 */
import fs from 'node:fs';
import path from 'node:path';

interface AuditSpot {
  id: string;
  label: string;
  lat: number;
  lon: number;
}

const SPOTS: AuditSpot[] = [
  { id: 'z0_tnagar', label: 'Z0 Central Commercial (T. Nagar)', lat: 13.0418, lon: 80.2341 },
  { id: 'z1_georgetown', label: 'Z1 Old City / Bazaar (George Town)', lat: 13.0955, lon: 80.2835 },
  { id: 'z2_marina', label: 'Z2 Coastal / Heritage (Marina Beach)', lat: 13.04995, lon: 80.2824 },
  { id: 'z3_egmore', label: 'Z3 Transit Core (Egmore)', lat: 13.0794, lon: 80.2567 },
  { id: 'z4_annanagar', label: 'Z4 Planned Residential (Anna Nagar)', lat: 13.085, lon: 80.2101 },
  { id: 'z5_guindy', label: 'Z5 South-West Mixed (Guindy)', lat: 13.0067, lon: 80.2206 },
  { id: 'z6_omr', label: 'Z6 OMR IT Corridor (Perungudi)', lat: 12.9611, lon: 80.2446 },
  { id: 'z7_orr', label: 'Z7 ORR / Fringe (West ORR)', lat: 13.118, lon: 80.149 },
  { id: 'lm_marina_beach', label: 'Landmark: Marina Beach', lat: 13.0499526, lon: 80.2824026 },
  { id: 'lm_kapaleeshwarar', label: 'Landmark: Kapaleeshwarar Temple', lat: 13.03376, lon: 80.2699156 },
  { id: 'lm_central', label: 'Landmark: Chennai Central', lat: 13.0827, lon: 80.275 },
];

function getArg(name: string, fallback: string): string {
  const idx = process.argv.indexOf(name);
  return idx >= 0 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

async function main(): Promise<void> {
  const baseUrl = getArg('--url', 'http://localhost:4173').replace(/\/$/, '');
  const outDir = path.resolve(process.cwd(), getArg('--out', 'reports/runtime_audit'));
  const framesPerSpot = Math.max(12, Number(getArg('--frames', '36')) || 36);
  fs.mkdirSync(outDir, { recursive: true });

  // Dynamic import so TypeScript / offline CI does not fail when playwright is absent
  let chromium: { launch: (opts: Record<string, unknown>) => Promise<any> };
  try {
    const pw = await import('playwright' as string);
    chromium = pw.chromium;
  } catch {
    console.error(
      '[runtime_audit] ERROR: playwright is not installed.\n' +
        'Run locally: npm i -D playwright && npx playwright install chromium'
    );
    process.exit(1);
  }

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const externalRequests: string[] = [];

  const browser = await chromium.launch({
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });

  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();

    page.on('console', (msg: { type: () => string; text: () => string }) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err: Error) => {
      pageErrors.push(String(err?.message ?? err));
    });
    page.on('request', (req: { url: () => string }) => {
      const u = req.url();
      if (
        !u.startsWith('http://localhost') &&
        !u.startsWith('http://127.0.0.1') &&
        !u.startsWith('data:') &&
        !u.startsWith('blob:')
      ) {
        externalRequests.push(u);
      }
    });

    const targetUrl = `${baseUrl}/?audit=1`;
    console.log(`[runtime_audit] Opening ${targetUrl}`);
    await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 60_000 });
    await page.waitForFunction(() => typeof (window as any).__MARINA_AUDIT__ === 'function', { timeout: 25_000 });
    // Dismiss title screen if a Start button exists
    const startBtn = page.locator('button:has-text("PLAY"), button:has-text("START"), button:has-text("ENTER")').first();
    if ((await startBtn.count()) > 0 && (await startBtn.isVisible().catch(() => false))) {
      await startBtn.click().catch(() => {});
    }
    await page.waitForTimeout(2_500);

    const results: Array<{
      id: string;
      label: string;
      lat: number;
      lon: number;
      avgFrameMs: number;
      p95FrameMs: number;
      drawCalls: number | null;
      triangles: number | null;
      buildingCount: number | null;
      roadCount: number | null;
      screenshot: string;
    }> = [];

    for (const spot of SPOTS) {
      const teleported = await page.evaluate(
        ([lat, lon]: [number, number]) => {
          const fn = (window as any).__MARINA_AUDIT_TELEPORT__;
          return typeof fn === 'function' ? Boolean(fn(lat, lon)) : false;
        },
        [spot.lat, spot.lon]
      );
      if (!teleported) {
        console.warn(`[runtime_audit] WARN: __MARINA_AUDIT_TELEPORT__ returned false at ${spot.id}`);
      }
      await page.waitForTimeout(800);

      const frameTimes: number[] = await page.evaluate(async (n: number) => {
        const samples: number[] = [];
        let last = performance.now();
        for (let i = 0; i < n; i++) {
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
          const now = performance.now();
          samples.push(now - last);
          last = now;
        }
        return samples;
      }, framesPerSpot);

      const sorted = [...frameTimes].sort((a, b) => a - b);
      const avgMs = frameTimes.reduce((s, v) => s + v, 0) / Math.max(1, frameTimes.length);
      const p95Ms = percentile(sorted, 95);
      const snap = await page.evaluate(() => (window as any).__MARINA_AUDIT__?.() ?? null);
      const pngName = `${spot.id}.png`;
      await page.screenshot({ path: path.join(outDir, pngName), fullPage: false });

      results.push({
        id: spot.id,
        label: spot.label,
        lat: spot.lat,
        lon: spot.lon,
        avgFrameMs: Number(avgMs.toFixed(2)),
        p95FrameMs: Number(p95Ms.toFixed(2)),
        drawCalls: snap?.drawCalls ?? null,
        triangles: snap?.triangles ?? null,
        buildingCount: snap?.buildingCount ?? null,
        roadCount: snap?.roadCount ?? null,
        screenshot: pngName,
      });
      console.log(
        `[runtime_audit] ${spot.id.padEnd(18)} avg=${avgMs.toFixed(1)}ms  p95=${p95Ms.toFixed(1)}ms  ` +
          `dc=${snap?.drawCalls ?? 'n/a'}  tris=${snap?.triangles ?? 'n/a'}`
      );
    }

    const summary = {
      url: targetUrl,
      timestamp: new Date().toISOString(),
      consoleErrors,
      pageErrors,
      externalRequests,
      spots: results,
    };
    fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8');

    const failReasons: string[] = [];
    if (consoleErrors.length > 0) failReasons.push(`${consoleErrors.length} console error(s)`);
    if (pageErrors.length > 0) failReasons.push(`${pageErrors.length} page error(s)`);
    if (externalRequests.length > 0) failReasons.push(`${externalRequests.length} external network request(s)`);

    if (failReasons.length > 0) {
      console.error(`[runtime_audit] FAILED: ${failReasons.join(', ')}`);
      for (const e of consoleErrors) console.error('  [console.error]', e);
      for (const e of pageErrors) console.error('  [pageerror]', e);
      for (const u of externalRequests) console.error('  [external]', u);
      process.exit(1);
    }
    console.log(`[runtime_audit] PASSED (${results.length} spots captured -> ${outDir})`);
  } finally {
    await browser.close();
  }
}

void main();
