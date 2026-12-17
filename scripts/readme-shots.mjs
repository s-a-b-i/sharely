// Screenshots for the README (docs/images/): two real browsers with the extension pair up and send a file and a
// link, so the screens show real state; plus the website (needs `npm run preview:web` on :4173).
//   npm run build:site && node scripts/readme-shots.mjs
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import puppeteer from 'puppeteer';

const OUT = resolve('docs/images');
mkdirSync(OUT, { recursive: true });
const work = mkdtempSync(join(tmpdir(), 'sharely-shots-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cmd = (page, name, args) =>
  page.evaluate(
    (name, args) =>
      new Promise((res) => {
        const bc = new BroadcastChannel('sharely-engine');
        const id = Math.random().toString(36).slice(2);
        bc.onmessage = (e) => e.data?.kind === 'res' && e.data.id === id && res(e.data.result);
        bc.postMessage({ kind: 'cmd', id, cmd: name, args });
      }),
    name,
    args,
  );
const state = (page) =>
  page.evaluate(() => new Promise((res) => { const bc = new BroadcastChannel('sharely-engine'); bc.onmessage = (e) => e.data?.kind === 'state' && res(e.data.state); bc.postMessage({ kind: 'hello' }); }));

async function launch(name) {
  const prof = join(work, name);
  mkdirSync(join(prof, 'Default'), { recursive: true });
  writeFileSync(join(prof, 'Default', 'Preferences'), JSON.stringify({ download: { default_directory: join(work, `dl-${name}`), prompt_for_download: false } }));
  const browser = await puppeteer.launch({ headless: true, userDataDir: prof, enableExtensions: [resolve('dist')] });
  const sw = await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().endsWith('/background.js'));
  const id = new URL(sw.url()).host;
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 860, deviceScaleFactor: 2 });
  await page.goto(`chrome-extension://${id}/app.html`);
  await page.waitForSelector('[aria-label="Your device code"]');
  return { browser, id, page };
}

const A = await launch('a');
const B = await launch('b');
try {
  await cmd(A.page, 'updateSettings', [{ deviceName: 'Work laptop' }]);
  await cmd(B.page, 'updateSettings', [{ deviceName: 'Home PC' }]);
  let sa, sb;
  while (!(sa = await state(A.page)).me.code || sa.me.status !== 'online' || (sb = await state(B.page)).me.status !== 'online') await sleep(300);
  await cmd(A.page, 'addDevice', [sb.me.code]);
  await cmd(B.page, 'addDevice', [sa.me.code]);
  while (!(await state(A.page)).devices.some((d) => d.online && d.pairedBack)) await sleep(300);

  // A real file from B to A, and a link from A to B.
  const file = join(work, 'Quarterly-report.pdf');
  writeFileSync(file, Buffer.alloc(48 * 1024 * 1024, 7));
  await (await B.page.$('input[type="file"][multiple]')).uploadFile(file);
  await B.page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => /^Send \d+ file/.test(b.textContent.trim())));
  await B.page.$$eval('button', (bs) => [...bs].find((b) => /^Send \d+ file/.test(b.textContent.trim()))?.click());
  await cmd(A.page, 'sendText', [sb.me.code, 'https://github.com/s-a-b-i/sharely']);
  while (!(await state(A.page)).transfers.some((t) => t.direction === 'in' && t.status === 'done')) await sleep(300);
  await sleep(1500);

  await A.page.bringToFront();
  await A.page.setViewport({ width: 900, height: 1100, deviceScaleFactor: 2 });
  await sleep(500);
  await A.page.screenshot({ path: join(OUT, 'app.png') });
  // Phone-width view: the README and the landing page (src/web/public/screens) both use it.
  await A.page.setViewport({ width: 390, height: 780, deviceScaleFactor: 2 });
  await sleep(500);
  await A.page.screenshot({ path: join(OUT, 'phone.png') });
  mkdirSync(resolve('src/web/public/screens'), { recursive: true });
  copyFileSync(join(OUT, 'phone.png'), resolve('src/web/public/screens/phone.png'));
  const pop = await A.browser.newPage();
  await pop.setViewport({ width: 380, height: 600, deviceScaleFactor: 2 });
  await pop.goto(`chrome-extension://${A.id}/popup.html`);
  await pop.bringToFront();
  await sleep(1500);
  await pop.screenshot({ path: join(OUT, 'popup.png'), fullPage: true });
} finally {
  await A.browser.close();
  await B.browser.close();
}

// The website.
const web = await puppeteer.launch({ headless: true });
try {
  const p = await web.newPage();
  await p.setViewport({ width: 1280, height: 800, deviceScaleFactor: 2 });
  await p.goto('http://localhost:4173/');
  await sleep(800);
  await p.screenshot({ path: join(OUT, 'landing.png') });
} finally {
  await web.close();
}
rmSync(work, { recursive: true, force: true });
console.log('screenshots in docs/images');
