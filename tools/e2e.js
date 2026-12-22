'use strict';
// Browser end-to-end check: 4 players + 1 spectator in separate browser contexts
// talking over a local MQTT broker (same pattern as BINGO/tools/e2e.js).
// Requires Playwright + Chrome/Chromium:
//   npm i --no-save playwright && CHROME="/path/to/chrome" node tools/e2e.js
const path = require('path');
const fs = require('fs');
const assert = require('assert');
const { chromium } = require('playwright');
const { startBroker } = require('./dev-broker');
const { createStaticServer } = require('./serve');

const MQTT_JS = fs.readFileSync(path.join(__dirname, '..', 'node_modules', 'mqtt', 'dist', 'mqtt.min.js'));

(async () => {
  const broker = await startBroker(8884);
  const web = createStaticServer();
  await new Promise((r) => web.listen(0, r));
  const base = `http://localhost:${web.address().port}/`;
  const q = (extra = '') => `${base}?broker=ws://localhost:8884${extra}`;
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const errors = [];

  async function openClient(label) {
    const ctx = await browser.newContext({ viewport: { width: 1360, height: 860 } });
    await ctx.route('**/unpkg.com/mqtt**', (r) => r.fulfill({ contentType: 'text/javascript', body: MQTT_JS }));
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));
    page.on('console', (m) => m.type() === 'error' && errors.push(`${label}: ${m.text()}`));
    return page;
  }

  try {
    const host = await openClient('host');
    await host.goto(q());
    await host.fill('#name-input', 'MarshalHost');
    await host.click('#create-btn');
    await host.waitForSelector('#screen-room:not(.hidden)');
    const code = (await host.textContent('#room-code')).trim();
    assert.match(code, /^[A-Z0-9]{4}$/);

    const guests = [];
    for (let i = 1; i <= 3; i++) {
      const p = await openClient(`guest${i}`);
      await p.goto(q(`&room=${code}`));
      await p.fill('#name-input', `Hunter${i}`);
      await p.click('#join-btn');
      await p.waitForSelector('#screen-room:not(.hidden)');
      guests.push(p);
    }

    const spec = await openClient('spectator');
    await spec.goto(q(`&room=${code}&spectator=1`));
    await spec.waitForSelector('#screen-room:not(.hidden)');

    await host.waitForFunction(() => document.querySelectorAll('#lobby-player-list li').length === 4);
    await host.click('#start-btn');
    await host.waitForSelector('#arena-view:not(.hidden)');
    for (const g of guests) await g.waitForSelector('#arena-view:not(.hidden)');
    await spec.waitForSelector('#arena-view:not(.hidden)');
    assert.ok(await spec.isHidden('#player-hud'), 'spectator must not see player HUD');

    // Host reloads mid-match and restores cleanly
    await host.reload();
    await host.waitForSelector('#arena-view:not(.hidden)');
    assert.strictEqual((await host.textContent('#room-code')).trim(), code);

    // Host clicks End Match -> everyone sees ENDED / end overlay
    host.on('dialog', (d) => d.accept());
    await host.click('#end-match-btn');
    await host.waitForFunction(() => /ENDED/i.test(document.getElementById('phase-badge').textContent), null, { timeout: 8000 });
    await spec.waitForFunction(() => /ENDED/i.test(document.getElementById('phase-badge').textContent), null, { timeout: 8000 });

    const real = errors.filter((e) => !/favicon|Failed to load resource/.test(e));
    assert.deepStrictEqual(real, [], 'no page errors');
    console.log('e2e OK, table', code);
  } finally {
    await browser.close();
    broker.close();
    web.close();
  }
})().catch((e) => {
  console.error('E2E FAILED:', e);
  process.exit(1);
});
