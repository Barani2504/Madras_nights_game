import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('/usr/local/share/bun-global/node_modules/playwright-core');

const log = (msg) => console.log(`[${new Date().toISOString().slice(11, 23)}] ${msg}`);
const executablePath = '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell';

const browser = await chromium.launch({
  headless: true,
  executablePath,
  args: [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--use-gl=angle',
    '--use-angle=swiftshader-webgl',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--disable-gpu-sandbox',
    '--mute-audio',
  ],
});

try {
  const ctx = await browser.newContext({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('console', (m) => log(`[console:${m.type()}] ${m.text()}`));
  page.on('pageerror', (e) => log(`[pageerror] ${e.message}`));

  // Track WebGL draw/shader calls and pause rAF cleanly
  await page.addInitScript(() => {
    const origRaf = window.requestAnimationFrame.bind(window);
    window.__rafPaused = false;
    window.__rafCount = 0;
    window.__rafPending = [];
    window.requestAnimationFrame = (cb) => {
      if (window.__rafPaused) {
        window.__rafPending.push(cb);
        return window.__rafPending.length;
      }
      return origRaf((ts) => {
        window.__rafCount++;
        setTimeout(() => {
          if (window.__rafPaused) window.__rafPending.push(cb);
          else cb(ts);
        }, 60);
      });
    };
    window.__setRafPaused = (p) => {
      window.__rafPaused = p;
      if (!p) {
        const list = window.__rafPending.splice(0, window.__rafPending.length);
        for (const cb of list) origRaf(cb);
      }
    };
  });

  log('goto...');
  await page.goto('http://127.0.0.1:3000/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('button:has-text("Explore Chennai")', { timeout: 45000 });
  await page.waitForTimeout(800);
  await page.evaluate(() => window.__setRafPaused(true));
  log(`Title rAF count: ${await page.evaluate(() => window.__rafCount)}`);

  const t1 = Date.now();
  await page.screenshot({ path: '.playwright-cli/bisect_title.png', animations: 'disabled', timeout: 25000 });
  log(`TITLE screenshot OK in ${Date.now() - t1}ms`);

  // Now click Explore Chennai and run ONLY 2 frames!
  await page.click('button:has-text("Explore Chennai")');
  await page.evaluate(() => window.__setRafPaused(false));
  await page.waitForTimeout(1200);
  await page.evaluate(() => window.__setRafPaused(true));
  log(`Playing rAF count: ${await page.evaluate(() => window.__rafCount)}`);

  const t2 = Date.now();
  await page.screenshot({ path: '.playwright-cli/bisect_playing.png', animations: 'disabled', timeout: 25000 });
  log(`PLAYING screenshot OK in ${Date.now() - t2}ms`);
} finally {
  await browser.close();
  log('Closed.');
}
