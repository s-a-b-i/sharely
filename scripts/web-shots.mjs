// Website screenshots for the README (docs/images/web-*.png, landing*.png), in light and dark.
// Two browsers open the web app, pair, and one picks a few images and a large file, then sends them, so the
// shots show the tile grid and live progress. Needs the built site served on :4173 (npm run preview:web).
//   npm run build:site && npm run preview:web   (in another terminal)   node scripts/web-shots.mjs
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import puppeteer from 'puppeteer';

const SITE = 'http://localhost:4173';
const DOCS = resolve('docs/images');
mkdirSync(DOCS, { recursive: true });
const work = mkdtempSync(join(tmpdir(), 'hopdrop-web-shots-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const me = (p) => p.evaluate(() => window.__hopdrop.getState().me);
const clickSend = (p) => p.$$eval('button', (bs) => [...bs].find((b) => /^Send \d+ file/.test(b.textContent.trim()))?.click());

const a = await puppeteer.launch({ headless: true, userDataDir: join(work, 'a') });
const b = await puppeteer.launch({ headless: true, userDataDir: join(work, 'b') });
try {
  const pa = await a.newPage();
  const pb = await b.newPage();
  await pa.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
  await pa.setViewport({ width: 1280, height: 860, deviceScaleFactor: 2 });
  await pa.goto(`${SITE}/?e2e`);
  await pb.goto(`${SITE}/?e2e`);
  let ma, mb;
  do {
    await sleep(300);
    ma = await me(pa);
    mb = await me(pb);
  } while (ma.status !== 'online' || mb.status !== 'online');
  await pa.evaluate((c) => window.__hopdrop.updateSettings({ deviceName: 'iPhone' }).then(() => window.__hopdrop.addDevice(c)), mb.code);
  await pb.evaluate((c) => window.__hopdrop.updateSettings({ deviceName: 'Windows PC' }).then(() => window.__hopdrop.addDevice(c)), ma.code);
  while (!(await pa.evaluate(() => window.__hopdrop.getState().devices.some((d) => d.online && d.pairedBack)))) await sleep(300);

  // A link first, so Activity is not empty.
  await pb.evaluate((c) => window.__hopdrop.sendText(c, 'https://github.com/s-a-b-i/hopdrop'), ma.code);
  await sleep(1500);

  // Pictures (real images from the repo) and one large file, so the transfer is still running for the shot.
  const files = ['app.png', 'popup.png', 'landing.png', 'icon.png'].map((n, i) => {
    const to = join(work, `IMG_42${10 + i}.png`);
    copyFileSync(join(DOCS, n), to);
    return to;
  });
  const big = join(work, 'holiday-video.mov');
  writeFileSync(big, Buffer.alloc(400 * 1024 * 1024, 1));
  files.push(big);
  await pa.bringToFront();
  await (await pa.$('input[type="file"][multiple]')).uploadFile(...files);
  await sleep(1200);
  await pa.screenshot({ path: join(DOCS, 'web-picked.png') });
  await clickSend(pa);
  await sleep(4000);
  await pa.screenshot({ path: join(DOCS, 'web-app.png') });
  await pa.evaluate(() => (document.documentElement.dataset.theme = 'dark'));
  await sleep(300);
  await pa.screenshot({ path: join(DOCS, 'web-app-dark.png') });
  await pa.evaluate(() => (document.documentElement.dataset.theme = 'light'));
  await pa.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  await sleep(800);
  await pa.screenshot({ path: join(DOCS, 'web-phone.png') });

  const l = await a.newPage();
  await l.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
  await l.setViewport({ width: 1280, height: 800, deviceScaleFactor: 2 });
  await l.goto(`${SITE}/download`);
  await sleep(1200);
  await l.bringToFront();
  await l.screenshot({ path: join(DOCS, 'landing.png') });
  await l.evaluate(() => (document.documentElement.dataset.theme = 'dark'));
  await sleep(300);
  await l.screenshot({ path: join(DOCS, 'landing-dark.png') });
} finally {
  await a.close();
  await b.close();
  rmSync(work, { recursive: true, force: true });
}
console.log('website screenshots written');
