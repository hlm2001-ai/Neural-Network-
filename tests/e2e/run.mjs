// End-to-end tests of the production build in headless Chromium.
//   npm run build && npm run test:e2e
// Hand gestures are driven through the full pipeline (state machine → routing → UI) with
// synthetic hands via ?testhooks=1, and the camera path is exercised with Chromium's fake webcam.
import { createRequire } from 'node:module';
// Playwright is resolved like require() so a globally installed copy also works.
// On your machine: npm i -D playwright && npx playwright install chromium
const { chromium } = createRequire(import.meta.url)('playwright');
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const PORT = 4179;
const BASE = `http://localhost:${PORT}/`;
const OUT = path.resolve('tests/e2e/artifacts');
fs.mkdirSync(OUT, { recursive: true });

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'pipe' });
process.on('exit', () => server.kill());
await new Promise((res, rej) => {
  const to = setTimeout(() => rej(new Error('preview server did not start')), 30000);
  server.stdout.on('data', (d) => { if (String(d).includes(String(PORT))) { clearTimeout(to); res(); } });
});

const browser = await chromium.launch({
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-angle=swiftshader'],
});
const results = [];
let failures = 0;
async function test(name, fn) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['camera'] });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|WebGL|GPU stall|GroupMarkerNotSet/i.test(m.text())) errors.push(m.text()); });
  const t0 = Date.now();
  try {
    await fn(page);
    if (errors.length) throw new Error('console errors: ' + errors.join(' | '));
    results.push(`PASS ${name} (${Date.now() - t0} ms)`);
  } catch (e) {
    failures++;
    results.push(`FAIL ${name}: ${e.message}`);
    await page.screenshot({ path: path.join(OUT, `FAIL-${name.replace(/\W+/g, '_')}.png`) }).catch(() => {});
  }
  await ctx.close();
}
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };
const shot = (page, name) => page.screenshot({ path: path.join(OUT, name + '.png') });

// Synthetic-hand helpers (call the in-page hook exposed with ?testhooks=1)
async function hand(page, pose, sx, sy, frames = 1, startT) {
  await page.evaluate(({ pose, sx, sy, frames, startT }) => {
    const h = window.__hlm;
    const p = h.aim(sx, sy);
    let t = startT ?? performance.now();
    for (let i = 0; i < frames; i++) { h.frame([{ pose, x: p.x, y: p.y }], t); t += 33; }
    window.__t = t;
  }, { pose, sx, sy, frames, startT });
}
async function centerOf(page, selector) {
  const b = await page.locator(selector).first().boundingBox();
  const vp = page.viewportSize();
  return { x: (b.x + b.width / 2) / vp.width, y: (b.y + b.height / 2) / vp.height };
}
async function pinchAt(page, selector) {
  const c = await centerOf(page, selector);
  await page.evaluate(() => window.__hlm.startSynthetic());
  await hand(page, 'point', c.x, c.y, 6);
  await page.evaluate(({ c }) => {
    const h = window.__hlm, p = h.aim(c.x, c.y);
    let t = window.__t;
    for (let i = 0; i < 6; i++) { h.frame([{ pose: 'pinch', x: p.x, y: p.y }], t); t += 33; }
    for (let i = 0; i < 6; i++) { h.frame([{ pose: 'point', x: p.x, y: p.y }], t); t += 33; }
    window.__t = t;
  }, { c });
}

await test('home loads, 3D hero renders, ML bundles are not loaded up front', async (page) => {
  const requested = [];
  page.on('request', (r) => requested.push(r.url()));
  await page.goto(BASE);
  await page.waitForSelector('.hero canvas');
  await page.waitForTimeout(800);
  const box = await page.locator('.hero canvas').boundingBox();
  const hero = await page.locator('.hero').boundingBox();
  expect(box && hero && box.width >= hero.width - 2 && box.height >= hero.height - 2, `hero canvas does not fill the hero (${JSON.stringify(box)})`);
  expect(!requested.some((u) => /tfjs/.test(u)), 'tfjs chunk loaded on the home page');
  expect(!requested.some((u) => /hand_landmarker|vision_wasm/.test(u)), 'hand model loaded before hand control was enabled');
  await page.mouse.move(1000, 400);
  await page.waitForTimeout(1200);
  await shot(page, '01-home');
});

await test('Arabic switches the layout to RTL', async (page) => {
  await page.goto(BASE);
  await page.getByRole('button', { name: /Switch language/ }).click();
  expect((await page.getAttribute('html', 'dir')) === 'rtl', 'dir is not rtl');
  expect(await page.getByText('الذكاء الاصطناعي، أبعد من اللمس').first().isVisible(), 'Arabic tagline missing');
  await page.waitForTimeout(600);
  await shot(page, '02-home-ar');
  await page.goto(BASE + '#/train');
  await page.waitForSelector('[data-testid=metrics]');
  await page.waitForTimeout(500);
  await shot(page, '02b-train-ar');
});

await test('build: validation reacts to the architecture', async (page) => {
  await page.goto(BASE + '#/build');
  await page.waitForSelector('text=Architecture checks');
  await page.getByRole('button', { name: /Remove layer 2/ }).first().click();
  await page.getByRole('button', { name: /Remove layer 1/ }).first().click();
  expect(await page.getByText(/cannot separate this dataset/).isVisible(), 'linear XOR warning missing');
  await page.getByRole('button', { name: 'Add hidden layer' }).click();
  await page.getByRole('button', { name: /More neurons in layer 1/ }).click();
  expect(await page.getByText('5 neurons').isVisible(), 'neuron count did not update');
  await shot(page, '03-build');
});

await test('training lab: a real network learns XOR (val accuracy ≥ 90%)', async (page) => {
  await page.goto(BASE + '#/train');
  await page.waitForSelector('[data-testid=train-toggle]:not([disabled])');
  await page.click('[data-testid=train-toggle]');
  await page.waitForFunction(() => {
    const s = [...document.querySelectorAll('[data-testid=metrics] .stat')];
    const v = s.find((e) => e.textContent.includes('Validation accuracy'));
    return v && parseFloat(v.querySelector('.v').textContent) >= 90;
  }, null, { timeout: 30000 });
  await page.click('[data-testid=train-toggle]');
  const epoch = Number(await page.textContent('[data-testid=epoch]'));
  expect(epoch > 0, 'epoch counter did not advance');
  await page.click('[data-testid=train-step]');
  await page.waitForSelector('text=Gradients of the last single step');
  await shot(page, '04-train');
});

await test('explorer: inspector shows the real calculation for a neuron', async (page) => {
  await page.goto(BASE + '#/explorer');
  await page.waitForSelector('.stage canvas');
  await page.click('[data-testid=reveal]');
  await page.click('summary');
  await page.getByRole('button', { name: 'Hidden 1 · 2' }).click();
  await page.waitForSelector('[data-testid=inspector]');
  const f = await page.textContent('[data-testid=inspector] .formula');
  expect(/z = Σ wᵢ·aᵢ \+ b/.test(f) && /a = tanh\(/.test(f), 'formula missing: ' + f);
  await page.click('[data-testid=step-next]');
  await page.waitForTimeout(1500);
  await shot(page, '05-explorer');
});

await test('air drawing: a drawn "1" is recognised by the CNN', async (page) => {
  await page.goto(BASE + '#/airdraw');
  await page.waitForSelector('text=Model: CNN trained on MNIST');
  const b = await page.locator('[data-testid=draw-canvas]').boundingBox();
  await page.mouse.move(b.x + b.width * 0.52, b.y + b.height * 0.18);
  await page.mouse.down();
  for (let i = 0; i <= 20; i++) await page.mouse.move(b.x + b.width * (0.52 - i * 0.002), b.y + b.height * (0.18 + i * 0.033));
  await page.mouse.up();
  await page.waitForSelector('[data-testid=prediction]', { timeout: 10000 });
  const d = await page.textContent('[data-testid=prediction]');
  expect(d === '1', 'predicted ' + d);
  await shot(page, '06-airdraw');
});

await test('gestures: pinch presses a button (synthetic hands through the full pipeline)', async (page) => {
  await page.goto(BASE + '?testhooks=1#/explorer');
  await page.waitForSelector('[data-testid=reveal]');
  expect((await page.textContent('[data-testid=reveal]')) === 'Reveal layers', 'unexpected start state');
  await pinchAt(page, '[data-testid=reveal]');
  await page.waitForFunction(() => document.querySelector('[data-testid=reveal]').textContent === 'Fold');
});

await test('gestures: open palm held still reveals the network; fist pauses', async (page) => {
  await page.goto(BASE + '?testhooks=1#/explorer');
  await page.waitForSelector('[data-testid=reveal]');
  await page.evaluate(() => window.__hlm.startSynthetic());
  await hand(page, 'open', 0.5, 0.5, 20);
  await page.waitForFunction(() => document.querySelector('[data-testid=reveal]').textContent === 'Fold');
  await hand(page, 'fist', 0.5, 0.5, 20, await page.evaluate(() => window.__t + 1000));
  await page.waitForSelector('text=Visualisation paused');
});

await test('gestures: swipe moves to the next module; air drawing disables swipe', async (page) => {
  await page.goto(BASE + '?testhooks=1#/build');
  await page.waitForSelector('text=Architecture checks');
  await page.evaluate(() => window.__hlm.startSynthetic());
  await page.evaluate(() => {
    const h = window.__hlm; let t = performance.now();
    for (let i = 0; i < 4; i++) { const p = h.aim(0.75, 0.5); h.frame([{ pose: 'open', x: p.x, y: p.y }], t); t += 33; }
    for (let i = 0; i < 12; i++) { const p = h.aim(0.75 - i * 0.035, 0.5); h.frame([{ pose: 'open', x: p.x, y: p.y }], t); t += 33; }
  });
  await page.waitForFunction(() => location.hash === '#/train', null, { timeout: 5000 });
  // On the air-drawing screen the same swipe must do nothing (context mask).
  await page.goto(BASE + '?testhooks=1#/airdraw');
  await page.waitForSelector('[data-testid=draw-canvas]');
  await page.evaluate(() => window.__hlm.startSynthetic());
  await page.evaluate(() => {
    const h = window.__hlm; let t = performance.now();
    for (let i = 0; i < 4; i++) { const p = h.aim(0.75, 0.5); h.frame([{ pose: 'open', x: p.x, y: p.y }], t); t += 33; }
    for (let i = 0; i < 12; i++) { const p = h.aim(0.75 - i * 0.035, 0.5); h.frame([{ pose: 'open', x: p.x, y: p.y }], t); t += 33; }
  });
  await page.waitForTimeout(800);
  expect((await page.evaluate(() => location.hash)) === '#/airdraw', 'swipe navigated away from the air canvas');
});

await test('gestures: pinch-drag draws on the air canvas', async (page) => {
  await page.goto(BASE + '?testhooks=1#/airdraw');
  await page.waitForSelector('text=Model: CNN trained on MNIST');
  const c = await centerOf(page, '[data-testid=draw-canvas]');
  await page.evaluate(() => window.__hlm.startSynthetic());
  await page.evaluate(({ c }) => {
    const h = window.__hlm; let t = performance.now();
    const at = (y) => h.aim(c.x, y);
    for (let i = 0; i < 5; i++) { const p = at(c.y - 0.2); h.frame([{ pose: 'point', x: p.x, y: p.y }], t); t += 33; }
    for (let i = 0; i < 30; i++) { const p = at(c.y - 0.2 + i * 0.014); h.frame([{ pose: 'pinch', x: p.x, y: p.y }], t); t += 33; }
    for (let i = 0; i < 6; i++) { const p = at(c.y + 0.22); h.frame([{ pose: 'point', x: p.x, y: p.y }], t); t += 33; }
  }, { c });
  await page.waitForSelector('[data-testid=prediction]', { timeout: 10000 });
  await shot(page, '07-airdraw-gesture');
});

await test('camera path: fake webcam starts, MediaPipe loads locally, camera stops on toggle', async (page) => {
  const requested = [];
  page.on('request', (r) => requested.push(r.url()));
  await page.goto(BASE + '#/guide');
  await page.click('[data-testid=hand-toggle]');
  await page.waitForSelector('text=Hand control on', { timeout: 30000 });
  await page.waitForSelector('.hand-pip', { timeout: 5000 });
  expect(requested.some((u) => u.includes('/models/hand_landmarker.task')), 'local hand model not requested');
  expect(!requested.some((u) => u.includes('storage.googleapis.com')), 'remote model fetched although a local copy exists');
  await page.waitForTimeout(1500);
  await shot(page, '08-guide-camera');
  const live = await page.evaluate(() => document.querySelector('video').srcObject?.getVideoTracks()[0]?.readyState);
  expect(live === 'live', 'camera track not live');
  await page.click('[data-testid=hand-toggle]');
  const after = await page.evaluate(() => document.querySelector('video').srcObject);
  expect(after === null, 'camera stream not released');
});

await test('mobile layout renders without horizontal overflow', async (page) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const r of ['', '#/explorer', '#/build', '#/train', '#/airdraw']) {
    await page.goto(BASE + r);
    await page.waitForTimeout(700);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over <= 1, `horizontal overflow ${over}px on ${r || 'home'}`);
  }
  await shot(page, '09-mobile-airdraw');
});

await browser.close();
server.kill();
console.log(results.join('\n'));
console.log(failures ? `\n${failures} failed` : '\nall e2e tests passed');
process.exit(failures ? 1 : 0);
