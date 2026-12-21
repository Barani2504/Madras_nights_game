import { createRequire } from 'node:module';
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
  const ctx = await browser.newContext({ viewport: { width: 800, height: 450 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();

  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`[error] ${m.text()}`);
    if (m.type() === 'warning' && !m.text().includes('GPU stall due to ReadPixels')) {
      errors.push(`[warn] ${m.text()}`);
    }
  });
  page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));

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
        }, 40);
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

  const waitFrames = async (n) => {
    const start = await page.evaluate(() => window.__rafCount);
    await page.evaluate(() => window.__setRafPaused(false));
    const deadline = Date.now() + 26000;
    while (Date.now() < deadline) {
      await page.waitForTimeout(200);
      const cur = await page.evaluate(() => window.__rafCount);
      if (cur >= start + n) break;
    }
    await page.evaluate(() => window.__setRafPaused(true));
    await page.waitForTimeout(80);
  };

  log('Opening app...');
  await page.goto('http://127.0.0.1:3000/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('button:has-text("Explore Chennai")', { timeout: 45000 });
  await page.click('button:has-text("Explore Chennai")');
  await waitFrames(3);
  await page.screenshot({ path: '.playwright-cli/v3_street_kai.png', animations: 'disabled', timeout: 25000 });
  log('Saved v3_street_kai.png');

  // Press F3 briefly to log live telemetry
  await page.keyboard.press('F3');
  await waitFrames(1);
  const f3Text = await page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | '));
  log(`F3: ${f3Text.slice(0, 700)}`);
  await page.keyboard.press('F3');

  // Aerial Overview (O)
  await page.keyboard.press('o');
  await waitFrames(2);
  await page.screenshot({ path: '.playwright-cli/v3_overview.png', animations: 'disabled', timeout: 25000 });
  log('Saved v3_overview.png');

  // Return to Street Cam and open Map (M) to confirm radar/map alignment
  await page.keyboard.press('o');
  await waitFrames(2);
  await page.screenshot({ path: '.playwright-cli/v3_street_2.png', animations: 'disabled', timeout: 25000 });
  log('Saved v3_street_2.png');

  log(`Console errors/warnings: ${errors.length}`);
  if (errors.length) log(errors.slice(0, 15).join('\n'));
} finally {
  await browser.close();
  log('Done.');
}
