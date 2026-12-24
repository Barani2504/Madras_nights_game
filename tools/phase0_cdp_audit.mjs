#!/usr/bin/env node
/**
 * tools/phase0_cdp_audit.mjs — Live Chromium CDP Phase 0 Visual & Perf Audit
 *
 * Uses the locally installed Playwright Chromium binary + Node 24 built-in WebSocket
 * (zero npm installs, zero network) to capture real WebGL2 screenshots of:
 *   - All 8 zones (Z0..Z7) at street level, rooftop, and map height
 *   - Walking, driving, suburban train (Central), Metro (2026), and flying (helicopter)
 * Collects console warnings/errors, WebGL shader logs, drawCalls, triangles, FPS & JS heap.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const CHROME_PATH =
  process.env.CHROME_PATH ||
  'C:\\Users\\baran\\AppData\\Local\\ms-playwright\\chromium-1234\\chrome-win64\\chrome.exe';
const PORT = 4173;
const CDP_PORT = 9223;
const OUT_DIR = path.resolve(process.cwd(), 'reports/phase0_shots');
fs.mkdirSync(OUT_DIR, { recursive: true });

const ZONES = [
  { id: 'Z0_tnagar', lat: 13.0418, lon: 80.2341 },
  { id: 'Z1_georgetown', lat: 13.0955, lon: 80.2835 },
  { id: 'Z2_marina', lat: 13.04995, lon: 80.2824 },
  { id: 'Z3_egmore', lat: 13.0794, lon: 80.2567 },
  { id: 'Z4_annanagar', lat: 13.085, lon: 80.2101 },
  { id: 'Z5_guindy', lat: 13.0067, lon: 80.2206 },
  { id: 'Z6_omr', lat: 12.9611, lon: 80.2446 },
  { id: 'Z7_orr', lat: 13.118, lon: 80.149 },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    http
      .get(url, (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => {
          try {
            resolve(JSON.parse(data));
          } catch (e) {
            reject(e);
          }
        });
      })
      .on('error', reject);
  });
}

async function waitForHttp(url, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      await fetchJson(url);
      return true;
    } catch {
      await sleep(300);
    }
  }
  return false;
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.consoleLogs = [];
    this.pageErrors = [];
    this.openPromise = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve);
      this.ws.addEventListener('error', reject);
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.consoleAPICalled') {
        const text = (msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        this.consoleLogs.push({ type: msg.params.type, text });
      } else if (msg.method === 'Runtime.exceptionThrown') {
        this.pageErrors.push(msg.params.exceptionDetails?.text || 'exception');
      }
    });
  }
  async send(method, params = {}) {
    await this.openPromise;
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expr) {
    const res = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    return res.result?.value;
  }
  async shot(filename) {
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(OUT_DIR, filename), Buffer.from(res.data, 'base64'));
  }
  close() {
    this.ws.close();
  }
}

async function main() {
  // Start Vite preview serving ./dist
  const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--host', '127.0.0.1', '--strictPort'], {
    shell: true,
    stdio: 'ignore',
  });
  let chrome;
  try {
    await sleep(2200);
    const userDir = path.join(OUT_DIR, '_chrome_profile');
    fs.rmSync(userDir, { recursive: true, force: true });
    fs.mkdirSync(userDir, { recursive: true });
    chrome = spawn(
      CHROME_PATH,
      [
        '--headless=new',
        `--remote-debugging-port=${CDP_PORT}`,
        `--user-data-dir=${userDir}`,
        '--window-size=1024,576',
        '--enable-webgl',
        '--ignore-gpu-blocklist',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-extensions',
        'about:blank',
      ],
      { stdio: 'ignore' }
    );

    const ready = await waitForHttp(`http://127.0.0.1:${CDP_PORT}/json/list`, 20000);
    if (!ready) throw new Error('Chrome CDP port did not open');

    const targets = await fetchJson(`http://127.0.0.1:${CDP_PORT}/json/list`);
    const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
    const cdp = new CdpClient(pageTarget.webSocketDebuggerUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${PORT}/?audit=1` });

    // Wait for audit hook AND click EXPLORE CHENNAI explicitly
    for (let i = 0; i < 60; i++) {
      const ok = await cdp.eval(`(() => {
        const b = Array.from(document.querySelectorAll('button')).find(x => /explore chennai/i.test(x.textContent || ''));
        if (b) { b.click(); return 'clicked'; }
        return typeof window.__MARINA_AUDIT__ === 'function' ? 'hook' : 'wait';
      })()`);
      if (ok === 'clicked') break;
      await sleep(500);
    }
    await sleep(3000);
    // Double-check playing state
    for (let i = 0; i < 20; i++) {
      const st = await cdp.eval(`window.__MARINA_AUDIT__?.()?.screen || 'none'`);
      if (st === 'PLAYING' || st === 'playing') break;
      await cdp.eval(`Array.from(document.querySelectorAll('button')).find(x => /explore chennai|start game/i.test(x.textContent || ''))?.click()`);
      await sleep(800);
    }
    await sleep(2000);

    const records = [];
    const sampleMetrics = async (label, file) => {
      await sleep(400);
      const perf = await cdp.eval(`(async () => {
        const times = [];
        let last = performance.now();
        for (let i = 0; i < 2; i++) {
          await new Promise(r => requestAnimationFrame(r));
          const now = performance.now();
          times.push(now - last);
          last = now;
        }
        const snap = window.__MARINA_AUDIT__?.() || {};
        const mem = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null;
        return { avgMs: times.reduce((a,b)=>a+b,0)/times.length, snap, mem };
      })()`);
      await cdp.shot(file);
      records.push({ label, file, avgMs: Number((perf?.avgMs || 0).toFixed(1)), memMb: perf?.mem ?? null, snap: perf?.snap ?? {} });
      console.log(`[CAP] ${label.padEnd(26)} avg=${(perf?.avgMs||0).toFixed(1)}ms  dc=${perf?.snap?.drawCalls ?? 'n/a'}  tris=${perf?.snap?.triangles ?? 'n/a'}  mem=${perf?.mem ?? 'n/a'}MB  scr=${perf?.snap?.screen ?? 'n/a'}`);
    };

    // Street views for all 8 zones + T. Nagar rooftop + Map Overview + modes
    for (const z of ZONES) {
      await cdp.eval(`window.__MARINA_AUDIT_TELEPORT__(${z.lat}, ${z.lon}, 28, false)`);
      await sampleMetrics(`${z.id}_street`, `${z.id}_street.png`);
    }
    await cdp.eval(`window.__MARINA_AUDIT_TELEPORT__(13.0418, 80.2341, 240, true)`);
    await sampleMetrics('Z0_tnagar_rooftop', 'Z0_tnagar_rooftop.png');
    await cdp.eval(`window.__MARINA_AUDIT_TELEPORT__(13.06, 80.24, 4800, true)`);
    await sampleMetrics('map_overview_1987', 'map_overview_1987.png');

    await cdp.eval(`window.__MARINA_AUDIT_ACTION__('setPeriod', '2026')`);
    await cdp.eval(`window.__MARINA_AUDIT_TELEPORT__(12.9611, 80.2446, 160, true)`);
    await sampleMetrics('mode_metro_omr_2026', 'mode_metro_omr_2026.png');

    await cdp.eval(`window.__MARINA_AUDIT_TELEPORT__(13.0827, 80.2750, 140, true)`);
    await sampleMetrics('mode_train_central', 'mode_train_central.png');

    await cdp.eval(`window.__MARINA_AUDIT_TELEPORT__(13.04995, 80.2824, 28, false)`);
    await cdp.eval(`window.__MARINA_AUDIT_ACTION__('summonHeli')`);
    await sampleMetrics('mode_fly_heli', 'mode_fly_heli.png');

    const warnings = cdp.consoleLogs.filter((l) => l.type === 'warning');
    const errors = cdp.consoleLogs.filter((l) => l.type === 'error');
    const summary = {
      timestamp: new Date().toISOString(),
      chrome: CHROME_PATH,
      shotsCaptured: records.length,
      warningsCount: warnings.length,
      errorsCount: errors.length,
      pageErrorsCount: cdp.pageErrors.length,
      warnings: warnings.slice(0, 60),
      errors: errors.slice(0, 60),
      pageErrors: cdp.pageErrors,
      records,
    };
    fs.writeFileSync(path.join(OUT_DIR, 'phase0_summary.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8');
    console.log(`[DONE] ${records.length} shots, ${warnings.length} warnings, ${errors.length} errors, ${cdp.pageErrors.length} pageErrors`);
    cdp.close();
  } finally {
    if (chrome) chrome.kill('SIGKILL');
    server.kill('SIGKILL');
  }
}

main().catch((e) => {
  console.error('[phase0_cdp_audit] FAILED:', e);
  process.exit(1);
});
