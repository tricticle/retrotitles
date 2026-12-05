import assert from 'node:assert/strict';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { chromium, webkit, devices } from 'playwright';

const ROOT = process.cwd();

async function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function runProfile(browserType, label, contextOptions) {
  const port = await getFreePort();
  const child = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  const baseUrl = `http://127.0.0.1:${port}/`;
  let browser;
  try {
    let ready = false;
    for (let i = 0; i < 40; i++) {
      try {
        const res = await fetch(baseUrl);
        if (res.ok) { ready = true; break; }
      } catch (e) {}
      await new Promise(r => setTimeout(r, 150));
    }
    assert.ok(ready, `server.js did not start for ${label}`);

    browser = await browserType.launch();
    const context = await browser.newContext({
      ...contextOptions,
      storageState: {
        cookies: [],
        origins: [{ origin: new URL(baseUrl).origin, localStorage: [{ name: 'retrotitles-local-runtimes', value: 'true' }] }]
      }
    });
    const page = await context.newPage();
    await page.addInitScript(() => {
      const transaction = IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction = function (...args) {
        const result = transaction.apply(this, args);
        result.addEventListener('error', event => console.log('[v0] IndexedDB request error:', event.target.error?.name, event.target.error?.message));
        return result;
      };
    });
    page.on('console', message => { if (message.text().startsWith('[v0]')) console.log(message.text()); });
    const errors = [];
    page.on('pageerror', err => errors.push(`pageerror: ${err.message}`));
    page.on('console', msg => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });

    await page.goto(baseUrl, { waitUntil: 'networkidle' });

    const isolated = await page.evaluate(() => window.crossOriginIsolated);
    assert.equal(isolated, true, `${label}: window.crossOriginIsolated should be true`);

    const touchDefault = await page.locator('#touch-controls-toggle').isChecked();
    assert.equal(touchDefault, false, `${label}: touch controls should default to OFF`);

    // Navigate tabs and verify Controls + Setup panels render cleanly
    await page.click('#tab-controls');
    await page.waitForSelector('#keyboard-mapping-list');
    const mappingRows = await page.locator('#keyboard-mapping-list .lp-mapping-row').count();
    assert.ok(mappingRows > 10, `${label}: expected key mapping rows in Controls Studio`);

    await page.click('#touch-controls-toggle');
    assert.equal(await page.locator('#touch-controls-toggle').isChecked(), true, `${label}: touch toggle should turn ON`);
    await page.click('#touch-controls-toggle');
    assert.equal(await page.locator('#touch-controls-toggle').isChecked(), false, `${label}: touch toggle should turn OFF`);

    await page.click('#tab-setup');
    await page.waitForSelector('#setup-env-grid .hub-env-card');

    // Launch a lightweight HTML5 test title to verify Play Stage, Perf HUD, and Upscaler drawer
    await page.click('#tab-library');
    await page.setInputFiles('#f', {
      name: 'smoke-test.html',
      mimeType: 'text/html',
      buffer: Buffer.from('<!DOCTYPE html><html><body><canvas id="c" width="320" height="240"></canvas><script>const ctx=document.getElementById("c").getContext("2d");ctx.fillStyle="#22aa66";ctx.fillRect(0,0,320,240);<\/script></body></html>')
    });

    try {
      await page.waitForSelector('#stage', { state: 'visible', timeout: 10000 });
    } catch (error) {
      const status = await page.locator('#msg').innerText();
      throw new Error(`${label}: title did not open. Status: ${status}. Browser errors: ${errors.join('; ') || 'none'}`, { cause: error });
    }
    await page.click('#upscaler-drawer-toggle');
    await page.waitForSelector('#upscaler-drawer', { state: 'visible' });
    await page.selectOption('#up-perf-hud', 'detailed');
    assert.equal(await page.locator('#perf-hud').getAttribute('data-mode'), 'detailed');

    // Toggle Play Stage touch button
    await page.click('#play-touch-toggle');
    assert.equal(await page.locator('#play-touch-toggle').getAttribute('aria-pressed'), 'true');
    await page.click('#play-touch-toggle');
    assert.equal(await page.locator('#play-touch-toggle').getAttribute('aria-pressed'), 'false');

    await page.click('#close-game');
    assert.deepEqual(errors, [], `${label}: unexpected browser errors: ${errors.join('; ')}`);
    console.log(`PASS browser smoke [${label}]`);
  } finally {
    if (browser) await browser.close();
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGTERM');
      await new Promise(r => child.once('exit', r));
    }
  }
}

await runProfile(chromium, 'Desktop Chromium', { viewport: { width: 1366, height: 840 } });
await runProfile(chromium, 'Android Mobile', { ...devices['Pixel 7'] });
await runProfile(webkit, 'iOS Safari WebKit', { ...devices['iPhone 14'] });
