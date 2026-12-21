async (page) => {
  await page.setViewportSize({ width: 800, height: 450 });
  const errors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error' || msg.type() === 'warning') {
      errors.push(`[${msg.type()}] ${msg.text()}`);
    }
  });
  page.on('pageerror', (err) => errors.push(`[pageerror] ${err.message}`));

  // Throttle requestAnimationFrame in headless SwiftShader so CPU never starves screenshot/IPC
  await page.addInitScript(() => {
    window.__rafPaused = false;
    window.__rafQueue = [];
    const origRaf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => {
      if (window.__rafPaused) {
        window.__rafQueue.push(cb);
        return window.__rafQueue.length;
      }
      return origRaf((t) => setTimeout(() => cb(t), 120));
    };
    window.__pauseRaf = () => { window.__rafPaused = true; };
    window.__resumeRaf = (steps = 1) => {
      window.__rafPaused = false;
      const q = window.__rafQueue.splice(0, window.__rafQueue.length);
      for (const cb of q) origRaf(cb);
      return q.length;
    };
  });

  await page.goto('http://127.0.0.1:3000/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('button:has-text("Explore Chennai")', { timeout: 45000 });
  await page.click('button:has-text("Explore Chennai")');
  await page.waitForTimeout(4500);

  // Open F3 telemetry briefly? First capture clean Marina Beach frame
  await page.evaluate(() => window.__pauseRaf());
  await page.waitForTimeout(250);
  const canvasInfo = await page.evaluate(() => {
    const c = document.querySelector('canvas');
    if (!c) return null;
    return { w: c.width, h: c.height, url: c.toDataURL('image/png') };
  });
  await page.screenshot({ path: '.playwright-cli/shot1_marina_live.png', animations: 'disabled', timeout: 30000 });

  // Open F3 telemetry overlay and grab text
  await page.keyboard.press('F3');
  await page.evaluate(() => window.__resumeRaf(1));
  await page.waitForTimeout(1200);
  await page.evaluate(() => window.__pauseRaf());
  const hudText = await page.evaluate(() => document.body.innerText);

  // Press O to toggle Overview and capture aerial Marina Beach view
  await page.keyboard.press('F3');
  await page.keyboard.press('o');
  await page.evaluate(() => window.__resumeRaf(1));
  await page.waitForTimeout(1800);
  await page.evaluate(() => window.__pauseRaf());
  await page.screenshot({ path: '.playwright-cli/shot2_marina_overview.png', animations: 'disabled', timeout: 30000 });

  return {
    errorsCount: errors.length,
    errors: errors.slice(0, 10),
    canvasSize: canvasInfo ? `${canvasInfo.w}x${canvasInfo.h}` : 'NONE',
    hudText: hudText.replace(/\n+/g, ' | ').slice(0, 600),
  };
}
