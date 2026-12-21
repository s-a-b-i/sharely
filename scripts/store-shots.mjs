// Chrome Web Store images, step 1: real screens of the built extension. Two separate browsers (two "computers") with
// dist/ installed pair up over the real connection server and send real files from this repo, so every screen shows
// real state. Writes release/chrome-web-store/raw/*.png; step 2 (scripts/store-art.mjs) frames them for the store.
//   bun run build (or the vite builds) && bun scripts/store-shots.mjs
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import puppeteer from 'puppeteer';

const OUT = resolve('release/chrome-web-store/raw');
mkdirSync(OUT, { recursive: true });
const work = mkdtempSync(join(tmpdir(), 'dropkiwi-store-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(`[${new Date().toISOString().slice(11, 19)}]`, ...a);

const cmd = (page, name, args) =>
  page.evaluate(
    (name, args) =>
      new Promise((res, rej) => {
        const bc = new BroadcastChannel('hopdrop-engine');
        const id = Math.random().toString(36).slice(2);
        bc.onmessage = (e) => {
          if (e.data?.kind !== 'res' || e.data.id !== id) return;
          bc.close();
          if (e.data.error) rej(new Error(e.data.error));
          else res(e.data.result);
        };
        bc.postMessage({ kind: 'cmd', id, cmd: name, args });
      }),
    name,
    args,
  );
const state = (page) =>
  page.evaluate(() => new Promise((res) => { const bc = new BroadcastChannel('hopdrop-engine'); bc.onmessage = (e) => { if (e.data?.kind === 'state') { bc.close(); res(e.data.state); } }; bc.postMessage({ kind: 'hello' }); }));
async function until(page, what, fn, ms = 60000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const s = await state(page).catch(() => null);
    if (s && fn(s)) return s;
    await sleep(300);
  }
  throw new Error(`timed out: ${what}`);
}

async function launch(name) {
  const prof = join(work, name);
  mkdirSync(join(prof, 'Default'), { recursive: true });
  writeFileSync(join(prof, 'Default', 'Preferences'), JSON.stringify({ download: { default_directory: join(work, `dl-${name}`), prompt_for_download: false } }));
  const browser = await puppeteer.launch({ headless: true, userDataDir: prof, enableExtensions: [resolve('dist')], protocolTimeout: 60000 });
  const sw = await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().endsWith('/background.js'));
  const id = new URL(sw.url()).host;
  const page = await browser.newPage();
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }, { name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.setViewport({ width: 1180, height: 720, deviceScaleFactor: 2 });
  await page.goto(`chrome-extension://${id}/app.html`);
  await page.waitForSelector('[aria-label="Your device code"]');
  return { browser, id, page };
}

async function popup(x, file, height = 600) {
  const pop = await x.browser.newPage();
  await pop.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }, { name: 'prefers-reduced-motion', value: 'reduce' }]);
  await pop.setViewport({ width: 380, height, deviceScaleFactor: 2 });
  await pop.goto(`chrome-extension://${x.id}/popup.html`);
  await pop.bringToFront();
  await sleep(1800);
  await pop.screenshot({ path: join(OUT, file) }); // what the popup shows: Chrome caps popups at 600 px high
  await pop.close();
}

const A = await launch('a');
const B = await launch('b');
try {
  // The names a person would give their two computers.
  await cmd(A.page, 'updateSettings', [{ deviceName: 'Work laptop' }]);
  await cmd(B.page, 'updateSettings', [{ deviceName: 'Home PC' }]);
  const sa = await until(A.page, 'A online', (s) => s.me.status === 'online' && s.me.code);
  const sb = await until(B.page, 'B online', (s) => s.me.status === 'online' && s.me.code);
  log('online', sa.me.code, sb.me.code);

  // 1. The first screen: this device's code, ready to add another.
  await A.page.bringToFront();
  await sleep(1200);
  await A.page.screenshot({ path: join(OUT, 'start.png') });

  // 2. A adds B by its code; B is asked first.
  const reach = cmd(A.page, 'reach', [sb.me.code]);
  await until(B.page, 'B asked', (s) => s.devices.some((d) => d.code === sa.me.code && !d.paired));
  await B.page.bringToFront();
  await sleep(1500);
  await B.page.screenshot({ path: join(OUT, 'ask.png') });
  await cmd(B.page, 'addDevice', [sa.me.code]);
  await reach;
  await until(A.page, 'paired', (s) => s.devices.some((d) => d.code === sb.me.code && d.online && d.pairedBack));
  log('paired');
  await sleep(5000); // the "Connected" moment on both screens passes

  // 3. Real files from this repo, from B to A, and a link from A to B.
  const files = ['docs/PROTOCOL.md', 'release/icon-512.png', 'docs/images/landing.png'].map((f) => resolve(f));
  await B.page.bringToFront();
  await (await B.page.$('input[type="file"][multiple]')).uploadFile(...files);
  await B.page.waitForSelector('[data-held]', { timeout: 20000 });
  await sleep(1200);
  await B.page.screenshot({ path: join(OUT, 'held.png') });
  await B.page.$eval('[data-send]', (b) => b.click()); // the only device is chosen already
  await cmd(A.page, 'sendText', [sb.me.code, 'https://github.com/s-a-b-i/sharely']);
  await until(A.page, 'files in', (s) => s.transfers.some((t) => t.direction === 'in' && t.status === 'done'));
  await until(B.page, 'link in', (s) => s.transfers.some((t) => t.direction === 'in' && t.status === 'done'));
  await sleep(1500);
  log('sent');

  // 4. The full page with a device and history, on both sides.
  for (const [x, file] of [[A, 'app-a.png'], [B, 'app-b.png']]) {
    await x.page.bringToFront();
    await x.page.reload();
    await x.page.waitForSelector('[aria-label="Your device code"]', { timeout: 30000 }).catch(() => undefined);
    await sleep(2000);
    await x.page.screenshot({ path: join(OUT, file) });
  }

  // 5. The toolbar popup.
  await popup(A, 'popup.png');
  log('done');
} finally {
  await A.browser.close().catch(() => undefined);
  await B.browser.close().catch(() => undefined);
  rmSync(work, { recursive: true, force: true });
}
console.log(`raw screens in ${OUT}`);
