// Distances: one device turns them on, the other is asked, and once it shares both see how far apart they are. Turning
// it off takes it back on the other side.
//   npm run build:web && npm run preview:web (in another terminal) && node tests/e2e-distance.mjs [screenshot dir]
import { join } from 'node:path';
import puppeteer from 'puppeteer';

const SITE = process.env.HOPDROP_SITE || 'http://localhost:4173';
const shots = process.argv[2];
const b = await puppeteer.launch({ headless: true });
const open = async (width, height, latitude, longitude) => {
  const c = await b.createBrowserContext();
  await c.overridePermissions(SITE, ['geolocation']);
  const p = await c.newPage();
  await p.setGeolocation({ latitude, longitude });
  await p.setViewport({ width, height, deviceScaleFactor: 1.5 });
  await p.goto(`${SITE}/app?e2e`);
  await p.waitForFunction(() => window.__hopdrop?.getState().me.status === 'online', { timeout: 30000 });
  return p;
};
const press = (p, name) => p.$$eval('button', (l, name) => l.find((x) => x.textContent.trim() === name).click(), name);
const says = (p, text) => p.waitForFunction((t) => document.body.innerText.includes(t), { timeout: 15000 }, text);
const code = (p) => p.evaluate(() => window.__hopdrop.getState().me.code);
try {
  const [x, y] = await Promise.all([open(1440, 780, 52.52, 13.405), open(390, 760, 52.5, 13.46)]);
  const [cx, cy] = await Promise.all([code(x), code(y)]);
  await x.evaluate((c) => window.__hopdrop.addDevice(c), cy);
  await y.evaluate((c) => window.__hopdrop.addDevice(c), cx);
  await x.waitForSelector('[data-star="linked"]', { timeout: 30000 });
  await Promise.all([x, y].map((p) => p.waitForFunction(() => !document.querySelector('[data-stage]'), { timeout: 20000 })));
  if (await y.$('[data-place-ask]')) throw new Error('asked before anybody shared');
  await press(x, 'Show distances');
  await says(x, 'It has not shared its location yet');
  await y.waitForSelector('[data-place-ask]', { timeout: 10000 });
  if (shots) await Promise.all([x.screenshot({ path: join(shots, 'distance-1.png') }), y.screenshot({ path: join(shots, 'distance-ask.png') })]);
  await press(y, 'Share');
  await Promise.all([says(x, '4.3 km away'), says(y, '4.3 km away')]);
  if (shots) {
    await new Promise((r) => setTimeout(r, 900));
    await Promise.all([x.screenshot({ path: join(shots, 'distance-2.png') }), y.screenshot({ path: join(shots, 'distance-phone.png') })]);
  }
  await press(x, 'Hide distances');
  await y.waitForFunction(() => window.__hopdrop.getState().devices.every((d) => !d.place), { timeout: 10000 });
  console.log('PASS');
} catch (e) {
  console.error('FAIL', e.message);
  process.exitCode = 1;
} finally {
  await b.close();
}
