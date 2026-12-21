import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('/usr/local/share/bun-global/node_modules/playwright-core');

const log = (msg) => console.log(`[${new Date().toISOString().slice(11, 23)}] ${msg}`);

const executablePath = fs.existsSync('/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell')
  ? '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell'
  : undefined;

const browser = await chromium.launch({
  headless: true,
  executablePath,
  args: [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--disable-gpu-sandbox',
    '--mute-audio',
  ],
});

try {
  const ctx = await browser.newContext({ viewport: { width: 800, height: 450 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();

  const consoleMsgs = [];
  page.on('console', (m) => {
    const t = m.type();
    if (t === 'error' || t === 'warning') {
      const s = `[${t}] ${m.text()}`;
      consoleMsgs.push(s);
      log(s);
    }
  });
  page.on('pageerror', (e) => {
    const s = `[pageerror] ${e.message}`;
    consoleMsgs.push(s);
    log(s);
  });

  // Throttle rAF cleanly so CPU SwiftShader renders frames without starving CDP screenshot/evaluate
  await page.addInitScript(() => {
    const origRaf = window.requestAnimationFrame.bind(window);
    window.__rafPaused = false;
    window.__rafPending = [];
    window.requestAnimationFrame = (cb) => {
      if (window.__rafPaused) {
        window.__rafPending.push(cb);
        return window.__rafPending.length;
      }
      return origRaf((ts) => {
        setTimeout(() => {
          if (window.__rafPaused) window.__rafPending.push(cb);
          else cb(ts);
        }, 45);
      });
    };
    window.__setRafPaused = (p) => {
      window.__rafPaused = p;
      if (!p) {
        const list = window.__rafPending.splice(0, window.__rafPending.length);
        for (const cb of list) origRaf(cb);
      }
    };
    // Capture WebGL canvas pixels via preserveDrawingBuffer fallback only if needed
    const origGetCtx = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, attrs) {
      if (type === 'webgl2' || type === 'webgl') {
        attrs = Object.assign({}, attrs, { preserveDrawingBuffer: true });
      }
      return origGetCtx.call(this, type, attrs);
    };
  });

  log('goto http://127.0.0.1:3000/...');
  await page.goto('http://127.0.0.1:3000/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('button:has-text("Explore Chennai")', { timeout: 45000 });
  log('Title screen ready! Waiting 1.2s...');
  await page.waitForTimeout(1200);

  log('Clicking Explore Chennai...');
  await page.click('button:has-text("Explore Chennai")');
  await page.waitForTimeout(2500);

  log('Pausing rAF for Marina Beach capture...');
  await page.evaluate(() => window.__setRafPaused(true));
  await page.waitForTimeout(200);

  const hud1 = await page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | '));
  log(`HUD1: ${hud1.slice(0, 260)}`);

  const canvasMeta = await page.evaluate(() => {
    const c = document.querySelector('canvas');
    return c ? `${c.width}x${c.height} (css ${c.clientWidth}x${c.clientHeight})` : 'NONE';
  });
  log(`Canvas: ${canvasMeta}`);

  const tShot = Date.now();
  await page.screenshot({ path: '.playwright-cli/shot1_marina_2200.png', animations: 'disabled', timeout: 45000 });
  log(`Saved .playwright-cli/shot1_marina_2200.png in ${Date.now() - tShot}ms`);

  // Press F3 and pump 2 frames to inspect live telemetry
  await page.keyboard.press('F3');
  await page.evaluate(() => window.__setRafPaused(false));
  await page.waitForTimeout(800);
  await page.evaluate(() => window.__setRafPaused(true));
  const f3Text = await page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | '));
  log(`F3: ${f3Text.slice(0, 500)}`);
  await page.screenshot({ path: '.playwright-cli/shot2_f3_telemetry.png', animations: 'disabled', timeout: 30000 });
  log('Saved .playwright-cli/shot2_f3_telemetry.png');

  // Toggle F3 off, press O for Aerial Overview to see Marina Beach shoreline, promenade, street & skyline!
  await page.keyboard.press('F3');
  await page.keyboard.press('o');
  await page.evaluate(() => window.__setRafPaused(false));
  await page.waitForTimeout(1000);
  await page.evaluate(() => window.__setRafPaused(true));
  await page.screenshot({ path: '.playwright-cli/shot3_overview.png', animations: 'disabled', timeout: 30000 });
  log('Saved .playwright-cli/shot3_overview.png');

  // Also grab close-up after returning to Street Cam + pressing W to step toward street/Kai/safehouse
  await page.keyboard.press('o');
  await page.evaluate(() => window.__setRafPaused(false));
  await page.keyboard.down('d');
  await page.waitForTimeout(600);
  await page.keyboard.up('d');
  await page.waitForTimeout(600);
  await page.evaluate(() => window.__setRafPaused(true));
  await page.screenshot({ path: '.playwright-cli/shot4_street_angle.png', animations: 'disabled', timeout: 30000 });
  log('Saved .playwright-cli/shot4_street_angle.png');

  log(`Console errors/warnings: ${consoleMsgs.length}`);
  if (consoleMsgs.length > 0) log(consoleMsgs.join('\n'));
} finally {
  await browser.close();
  log('Browser closed cleanly.');
}
